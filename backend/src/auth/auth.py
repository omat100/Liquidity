import re

from flask import Blueprint, jsonify, request
from flask_bcrypt import Bcrypt
from flask_jwt_extended import create_access_token

from ..models import User

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")
bcrypt = Bcrypt()
EMAIL_PATTERN = re.compile(r"^[A-Za-z0-9._%+-]+@[\w-]+(?:\.[\w-]+)+$")


@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password")
    if not email or not password: return {"status": False, "message": "No email or password"}, 400
    if not EMAIL_PATTERN.fullmatch(email): return {"status": False, "message":"Not a valid email"}, 400

    user = User.objects(email=email).first()
    if not user or not bcrypt.check_password_hash(user.password_hash, password):
        return {"status": False, "message": "Not valid email or password"}, 401

    token = create_access_token(identity=str(user.user_id), additional_claims={"username": user.username})
    return {
        "status": True,
        "access_token": token,
        "user": {"user_id": str(user.user_id), "username": user.username},
    }, 201


@auth_bp.post("/create")
def create():
    data = request.get_json(silent=True) or {}
    username = str(data.get("username", "")).strip().lower()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password")

    if not all((username, email, password)):
        return jsonify(status=False, message="Username, name, email, password are required."), 400
    if len(username) < 3 or not EMAIL_PATTERN.fullmatch(email):
        return jsonify(status=False, message="Enter a valid username and email."), 400
    if User.objects(email=email).first() or User.objects(username=username).first():
        return jsonify(status=False, message="Email or username is already registered."), 409

    user = User(
        email=email,
        username=username,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
    )
    user.save()
    return jsonify(status=True, message="Account created successfully."), 201
