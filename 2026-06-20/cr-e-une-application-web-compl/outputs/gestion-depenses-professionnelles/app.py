from datetime import datetime
from pathlib import Path
import sqlite3
import uuid

from flask import Flask, Response, flash, g, jsonify, redirect, render_template, request, send_file, url_for
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from werkzeug.utils import secure_filename


BASE_DIR = Path(__file__).resolve().parent
DATABASE = BASE_DIR / "instance" / "depenses.db"
UPLOAD_DIR = BASE_DIR / "uploads"
EXPORT_DIR = BASE_DIR / "exports"
ALLOWED_EXTENSIONS = {"pdf", "png", "jpg", "jpeg", "webp"}

app = Flask(__name__)
app.config["SECRET_KEY"] = "gestion-depenses-professionnelles"
app.config["UPLOAD_FOLDER"] = UPLOAD_DIR

for directory in (DATABASE.parent, UPLOAD_DIR, EXPORT_DIR):
    directory.mkdir(parents=True, exist_ok=True)


def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DATABASE)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_error):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = get_db()
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS avances (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            montant REAL NOT NULL,
            commentaire TEXT
        );

        CREATE TABLE IF NOT EXISTS depenses (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            designation TEXT NOT NULL,
            categorie TEXT NOT NULL,
            montant REAL NOT NULL,
            moyen_paiement TEXT NOT NULL CHECK (
                moyen_paiement IN ('Argent entreprise', 'Argent personnel')
            ),
            justificatif TEXT
        );
        """
    )
    db.commit()


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def save_justificatif(file_storage):
    if not file_storage or not file_storage.filename:
        return None
    if not allowed_file(file_storage.filename):
        raise ValueError("Format de justificatif non autorisé.")

    original_name = secure_filename(file_storage.filename)
    suffix = original_name.rsplit(".", 1)[1].lower()
    stored_name = f"{uuid.uuid4().hex}.{suffix}"
    file_storage.save(UPLOAD_DIR / stored_name)
    return stored_name


def money(value):
    return f"{float(value or 0):,.2f}".replace(",", " ").replace(".", ",") + " DH"


def parse_amount(value):
    return float(str(value).replace(" ", "").replace(",", "."))


def get_totals():
    db = get_db()
    total_avances = db.execute("SELECT COALESCE(SUM(montant), 0) FROM avances").fetchone()[0]
    depenses_entreprise = db.execute(
        "SELECT COALESCE(SUM(montant), 0) FROM depenses WHERE moyen_paiement = ?",
        ("Argent entreprise",),
    ).fetchone()[0]
    depenses_personnelles = db.execute(
        "SELECT COALESCE(SUM(montant), 0) FROM depenses WHERE moyen_paiement = ?",
        ("Argent personnel",),
    ).fetchone()[0]

    return {
        "total_avances": total_avances,
        "depenses_entreprise": depenses_entreprise,
        "depenses_personnelles": depenses_personnelles,
        "remboursement": depenses_personnelles,
        "solde_entreprise": total_avances - depenses_entreprise,
    }


def get_report_data(date_debut=None, date_fin=None):
    db = get_db()
    query = "SELECT * FROM depenses WHERE 1 = 1"
    params = []
    if date_debut:
        query += " AND date >= ?"
        params.append(date_debut)
    if date_fin:
        query += " AND date <= ?"
        params.append(date_fin)
    query += " ORDER BY date DESC, id DESC"

    rows = db.execute(query, params).fetchall()
    total_entreprise = sum(row["montant"] for row in rows if row["moyen_paiement"] == "Argent entreprise")
    total_personnel = sum(row["montant"] for row in rows if row["moyen_paiement"] == "Argent personnel")

    return {
        "rows": rows,
        "date_debut": date_debut,
        "date_fin": date_fin,
        "total_entreprise": total_entreprise,
        "total_personnel": total_personnel,
        "remboursement": total_personnel,
    }


def build_filters():
    db = get_db()
    categories = db.execute(
        "SELECT DISTINCT categorie FROM depenses WHERE categorie <> '' ORDER BY categorie"
    ).fetchall()
    return [row["categorie"] for row in categories]


def rows_to_dicts(rows):
    return [dict(row) for row in rows]


@app.template_filter("dh")
def dh_filter(value):
    return money(value)


@app.template_filter("date_fr")
def date_fr_filter(value):
    if not value:
        return ""
    try:
        return datetime.strptime(value, "%Y-%m-%d").strftime("%d/%m/%Y")
    except ValueError:
        return value


@app.route("/")
def index():
    init_db()
    db = get_db()
    search = request.args.get("q", "").strip()
    date_debut = request.args.get("date_debut", "").strip()
    date_fin = request.args.get("date_fin", "").strip()
    categorie = request.args.get("categorie", "").strip()
    moyen = request.args.get("moyen", "").strip()

    query = "SELECT * FROM depenses WHERE 1 = 1"
    params = []
    if search:
        query += " AND (designation LIKE ? OR categorie LIKE ?)"
        params.extend([f"%{search}%", f"%{search}%"])
    if date_debut:
        query += " AND date >= ?"
        params.append(date_debut)
    if date_fin:
        query += " AND date <= ?"
        params.append(date_fin)
    if categorie:
        query += " AND categorie = ?"
        params.append(categorie)
    if moyen:
        query += " AND moyen_paiement = ?"
        params.append(moyen)
    query += " ORDER BY date DESC, id DESC"

    depenses = db.execute(query, params).fetchall()
    avances = db.execute("SELECT * FROM avances ORDER BY date DESC, id DESC").fetchall()
    monthly_rows = db.execute(
        """
        SELECT substr(date, 1, 7) AS mois,
               SUM(CASE WHEN moyen_paiement = 'Argent entreprise' THEN montant ELSE 0 END) AS entreprise,
               SUM(CASE WHEN moyen_paiement = 'Argent personnel' THEN montant ELSE 0 END) AS personnel
        FROM depenses
        GROUP BY substr(date, 1, 7)
        ORDER BY mois
        """
    ).fetchall()

    return render_template(
        "index.html",
        totals=get_totals(),
        avances=avances,
        depenses=depenses,
        avances_json=rows_to_dicts(avances),
        depenses_json=rows_to_dicts(depenses),
        categories=build_filters(),
        monthly_rows=monthly_rows,
        filters={
            "q": search,
            "date_debut": date_debut,
            "date_fin": date_fin,
            "categorie": categorie,
            "moyen": moyen,
        },
    )


@app.route("/manifest.json")
def manifest():
    return send_file(BASE_DIR / "static" / "manifest.json", mimetype="application/manifest+json")


@app.route("/service-worker.js")
def service_worker():
    content = (BASE_DIR / "static" / "service-worker.js").read_text(encoding="utf-8")
    return Response(content, mimetype="application/javascript", headers={"Service-Worker-Allowed": "/"})


@app.route("/avances", methods=["POST"])
def add_avance():
    init_db()
    date = request.form.get("date")
    montant = parse_amount(request.form.get("montant", 0))
    commentaire = request.form.get("commentaire", "").strip()
    get_db().execute(
        "INSERT INTO avances (date, montant, commentaire) VALUES (?, ?, ?)",
        (date, montant, commentaire),
    )
    get_db().commit()
    flash("Avance ajoutée avec succès.")
    return redirect(url_for("index"))


@app.route("/depenses", methods=["POST"])
def add_depense():
    init_db()
    try:
        justificatif = save_justificatif(request.files.get("justificatif"))
    except ValueError as exc:
        flash(str(exc), "error")
        return redirect(url_for("index"))

    get_db().execute(
        """
        INSERT INTO depenses (date, designation, categorie, montant, moyen_paiement, justificatif)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            request.form.get("date"),
            request.form.get("designation", "").strip(),
            request.form.get("categorie", "").strip(),
            parse_amount(request.form.get("montant", 0)),
            request.form.get("moyen_paiement"),
            justificatif,
        ),
    )
    get_db().commit()
    flash("Dépense ajoutée avec succès.")
    return redirect(url_for("index"))


@app.route("/justificatifs/<filename>")
def justificatif(filename):
    return send_file(UPLOAD_DIR / filename)


@app.route("/rapport")
def rapport():
    init_db()
    data = get_report_data(request.args.get("date_debut"), request.args.get("date_fin"))
    return render_template("rapport.html", data=data)


@app.route("/api/totaux")
def api_totaux():
    init_db()
    return jsonify(get_totals())


@app.route("/export/excel")
def export_excel():
    init_db()
    data = get_report_data(request.args.get("date_debut"), request.args.get("date_fin"))
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Rapport"

    title = "Rapport des dépenses professionnelles"
    period = f"Période : {data['date_debut'] or 'début'} au {data['date_fin'] or 'fin'}"
    sheet.append([title])
    sheet.append([period])
    sheet.append([])
    sheet.append(["Date", "Désignation", "Paiement", "Montant (DH)"])

    for cell in sheet[4]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F2742")
        cell.alignment = Alignment(horizontal="center")

    for row in data["rows"]:
        sheet.append([date_fr_filter(row["date"]), row["designation"], row["moyen_paiement"], row["montant"]])

    sheet.append([])
    sheet.append(["Total payé par l'entreprise", "", "", data["total_entreprise"]])
    sheet.append(["Total payé personnellement", "", "", data["total_personnel"]])
    sheet.append(["Montant à rembourser", "", "", data["remboursement"]])

    thin = Side(style="thin", color="D8DEE9")
    for row in sheet.iter_rows():
        for cell in row:
            cell.border = Border(bottom=thin)
            cell.alignment = Alignment(vertical="center")

    sheet.column_dimensions["A"].width = 16
    sheet.column_dimensions["B"].width = 34
    sheet.column_dimensions["C"].width = 22
    sheet.column_dimensions["D"].width = 16

    filename = EXPORT_DIR / f"rapport-depenses-{datetime.now().strftime('%Y%m%d-%H%M%S')}.xlsx"
    workbook.save(filename)
    return send_file(filename, as_attachment=True, download_name=filename.name)


@app.route("/export/pdf")
def export_pdf():
    init_db()
    data = get_report_data(request.args.get("date_debut"), request.args.get("date_fin"))
    filename = EXPORT_DIR / f"rapport-depenses-{datetime.now().strftime('%Y%m%d-%H%M%S')}.pdf"

    doc = SimpleDocTemplate(str(filename), pagesize=A4, rightMargin=1.4 * cm, leftMargin=1.4 * cm)
    styles = getSampleStyleSheet()
    story = [
        Paragraph("Gestion des Dépenses Professionnelles", styles["Title"]),
        Paragraph("Rapport des dépenses", styles["Heading2"]),
        Paragraph(f"Période : {data['date_debut'] or 'début'} au {data['date_fin'] or 'fin'}", styles["Normal"]),
        Spacer(1, 0.5 * cm),
    ]

    table_data = [["Date", "Désignation", "Paiement", "Montant"]]
    for row in data["rows"]:
        table_data.append([date_fr_filter(row["date"]), row["designation"], row["moyen_paiement"], money(row["montant"])])

    table = Table(table_data, colWidths=[3 * cm, 6.5 * cm, 4 * cm, 3 * cm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F2742")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#D8DEE9")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("ALIGN", (3, 1), (3, -1), "RIGHT"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F5F7FA")]),
            ]
        )
    )
    story.extend(
        [
            table,
            Spacer(1, 0.6 * cm),
            Paragraph(f"Total payé par l'entreprise : {money(data['total_entreprise'])}", styles["Normal"]),
            Paragraph(f"Total payé personnellement : {money(data['total_personnel'])}", styles["Normal"]),
            Paragraph(f"Montant à rembourser : {money(data['remboursement'])}", styles["Heading3"]),
        ]
    )
    doc.build(story)
    return send_file(filename, as_attachment=True, download_name=filename.name)


if __name__ == "__main__":
    with app.app_context():
        init_db()
    app.run(debug=True)
