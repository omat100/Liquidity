import re

from flask import Blueprint, request
from flask_bcrypt import Bcrypt
from flask_jwt_extended import create_access_token

from ..models import Business, User, BUSINESS_TYPES

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

bcrypt = Bcrypt()

@auth_bp.post("/login")
def login():
    data = request.get_json(silent=True) or {}
    email = data.get("email")
    password = data.get("password")

    if not email: return {"status":False, "message": "No email provided"}, 404
    if not password: return {"status":False, "message": "No password provided"}, 404

    user = User.objects(email=email).first()
    if not user: return {"status": False, "message": "No such user exists"}, 400

    if bcrypt.check_password_hash(user.password_hash, password):
        access_token = create_access_token(
            identity=str(user.user_id),
            additional_claims={
                "role": user.role
            }
        )

        return {
            "status": True,
            "message": "Login successful",
            "access_token": access_token,
            "user": user.name
        }, 200

    return {"status":False,"message": "Invalid username or password"}, 401

# This is like the new user
# Who is trying to register his company and himselg
@auth_bp.post("/register")
def register():
    data = request.get_json(silent=True) or {}

    if not data:
        return {"status": False, "message": "No request"}, 404

    name = data.get("username")
    bname = data.get("bname")
    industry = data.get("industry")
    currency = data.get("currency", "INR")
    email = data.get("email")
    password = data.get("password")
    business_type = data.get("business_type")

    if not name or not email or not password or not business_type or not bname or not industry:
        return {"status": False, "message": "Missing required fields"}, 400

    pattern = r"^[A-Za-z0-9._%+-]+@[\w-]+(?:\.[\w-]+)+$"

    if not re.match(pattern, email):
        return {"status": False, "message": "Enter a valid email"}, 400

    if User.objects(email=email).first():
        return {"status": False, "message": "This email already exists"}, 409

    if User.objects(name=bname).first():
        return {"status": False, "message": "This business name already exists"}, 409

    if business_type not in BUSINESS_TYPES:
        return {"status": False, "message": "This is not a valid business type"}, 404

    user = User(
        email=email,
        name=name,
        password=password,
        role="OWNER"
    )
    user.save()
    business = Business(
        name = bname,
        email=email,
        business_type=business_type,
        industry=industry,
        currency=currency
    )
    business.save()

    return {"status": True, "message":"account created"}, 200
