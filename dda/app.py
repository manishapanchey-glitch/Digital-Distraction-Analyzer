from datetime import date, timedelta
import sqlite3
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory


BASE_DIR = Path(__file__).resolve().parent
DATABASE_PATH = BASE_DIR / "database.db"

app = Flask(__name__, static_folder=str(BASE_DIR), static_url_path="")


def get_db_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    return connection


def init_db():
    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT,
                age INTEGER,
                email TEXT
            )
            """
        )

        cursor.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email
            ON users(email)
            """
        )

        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS usage (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                app TEXT,
                time REAL,
                study REAL,
                date TEXT
            )
            """
        )

        connection.commit()
    except sqlite3.Error as error:
        print(f"Database initialization error: {error}")
    finally:
        if connection:
            connection.close()


@app.get("/")
def index():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/health")
def health():
    return jsonify({"success": True, "status": "ok"}), 200


@app.post("/save-user")
def save_user():
    payload = request.get_json(silent=True) or {}
    name = str(payload.get("name", "")).strip()
    email = str(payload.get("email", "")).strip().lower()
    age = payload.get("age")

    if not name or not email:
        return jsonify({"success": False, "message": "Name and email are required."}), 400

    try:
        age = int(age)
        if age <= 0:
            raise ValueError
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Age must be a positive number."}), 400

    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            INSERT INTO users (name, age, email)
            VALUES (?, ?, ?)
            ON CONFLICT(email) DO UPDATE SET
                name = excluded.name,
                age = excluded.age
            """,
            (name, age, email),
        )
        connection.commit()

        cursor.execute(
            "SELECT id, name, age, email FROM users WHERE email = ?",
            (email,),
        )
        user = cursor.fetchone()

        return jsonify(
            {
                "success": True,
                "message": "User saved successfully.",
                "user": dict(user) if user else None,
            }
        ), 201
    except sqlite3.Error as error:
        return jsonify({"success": False, "message": str(error)}), 500
    finally:
        if connection:
            connection.close()


@app.post("/add-data")
def add_data():
    payload = request.get_json(silent=True) or {}
    app_name = str(payload.get("app", "")).strip()
    time_spent = payload.get("time")
    study_time = payload.get("study")
    current_date = payload.get("date") or date.today().isoformat()

    if not app_name:
        return jsonify({"success": False, "message": "App name is required."}), 400

    try:
        time_spent = float(time_spent)
        study_time = float(study_time)
        if time_spent < 0 or study_time < 0:
            raise ValueError
    except (TypeError, ValueError):
        return jsonify({"success": False, "message": "Time values must be non-negative numbers."}), 400

    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            "INSERT INTO usage (app, time, study, date) VALUES (?, ?, ?, ?)",
            (app_name, time_spent, study_time, current_date),
        )
        connection.commit()

        return jsonify(
            {
                "success": True,
                "message": "Usage data added successfully.",
                "record_id": cursor.lastrowid,
                "date": current_date,
            }
        ), 201
    except sqlite3.Error as error:
        return jsonify({"success": False, "message": str(error)}), 500
    finally:
        if connection:
            connection.close()


@app.get("/user")
def get_user():
    email = request.args.get("email", "").strip().lower()

    if not email:
        return jsonify({"success": False, "message": "Email is required."}), 400

    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            "SELECT id, name, age, email FROM users WHERE email = ?",
            (email,),
        )
        user = cursor.fetchone()

        if not user:
            return jsonify({"success": False, "message": "User not found."}), 404

        return jsonify({"success": True, "user": dict(user)}), 200
    except sqlite3.Error as error:
        return jsonify({"success": False, "message": str(error)}), 500
    finally:
        if connection:
            connection.close()


@app.get("/get-data")
def get_data():
    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute("SELECT id, app, time, study, date FROM usage ORDER BY id DESC")
        rows = cursor.fetchall()

        return jsonify([dict(row) for row in rows]), 200
    except sqlite3.Error as error:
        return jsonify({"success": False, "message": str(error)}), 500
    finally:
        if connection:
            connection.close()


@app.get("/weekly-data")
def weekly_data():
    today = date.today()
    start_date = (today - timedelta(days=6)).isoformat()
    end_date = today.isoformat()

    connection = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor()
        cursor.execute(
            """
            SELECT id, app, time, study, date
            FROM usage
            WHERE date BETWEEN ? AND ?
            ORDER BY date DESC, id DESC
            """,
            (start_date, end_date),
        )
        rows = cursor.fetchall()

        return jsonify(
            {
                "start_date": start_date,
                "end_date": end_date,
                "records": [dict(row) for row in rows],
            }
        ), 200
    except sqlite3.Error as error:
        return jsonify({"success": False, "message": str(error)}), 500
    finally:
        if connection:
            connection.close()


init_db()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
