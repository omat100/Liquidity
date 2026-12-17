import os
from datetime import timedelta

from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS
from flask_jwt_extended import JWTManager

from .src.db.db import db

from backend.src.auth.auth import auth_bp
from backend.src.routes.test import test_bp

load_dotenv()

app = Flask(__name__)
CORS(app, resources={
    r"/api/*": {
        "origins": "https://tower-defense-roan-gamma.vercel.app",
        "allow_headers": ["Content-Type", "Authorization"],
        "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    }
})
app.config["JWT_SECRET_KEY"] = os.environ["JWT_SECRET_KEY"]
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(hours=1)
jwt = JWTManager(app)


app.register_blueprint(test_bp)
app.register_blueprint(auth_bp)

if __name__ == "__main__":
    app.run(port=6050, debug=True)
