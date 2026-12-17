import os
from datetime import timedelta

from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS

from backend.src.routes.simulation import simulation_bp
from backend.src.routes.test import test_bp

load_dotenv()

app = Flask(__name__)

cors_origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,https://tower-defense-roan-gamma.vercel.app"
).split(",")

CORS(app, resources={
    r"/api/*": {
        "origins": [o.strip() for o in cors_origins if o.strip()],
        "allow_headers": ["Content-Type", "Authorization"],
        "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    }
})

app.register_blueprint(test_bp)
app.register_blueprint(simulation_bp)

# Optional auth/db routes (only enabled when DB_URI and JWT_SECRET_KEY are configured)
if os.getenv("DB_URI") and os.getenv("JWT_SECRET_KEY"):
    from flask_jwt_extended import JWTManager
    from .src.db.db import db  # noqa: F401
    from backend.src.auth.auth import auth_bp

    app.config["JWT_SECRET_KEY"] = os.environ["JWT_SECRET_KEY"]
    app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(hours=1)
    jwt = JWTManager(app)
    app.register_blueprint(auth_bp)

if __name__ == "__main__":
    port = int(os.getenv("PORT", "6051"))
    app.run(host="0.0.0.0", port=port, debug=True)
