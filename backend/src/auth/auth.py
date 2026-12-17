from flask import Blueprint, request
from flask_bcrypt import Bcrypt
from flask_jwt_extended import create_access_token

from ..models import Business, User

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

@auth_bp.post("/login")
def login():
    data = request.get_json()
    email = data.get("email")
    password = data.get("password")

    if not email: return {"status":False, "message": "No email provided"}, 404
    if not password: return {"status":False, "message": "No password provided"}, 404

    user = User.objects(email=email).first()
    if not user: return {"status": False, "message": "No such user exists"}, 400
