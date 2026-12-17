import re

from flask import Blueprint, jsonify, request
from flask_bcrypt import Bcrypt
from flask_jwt_extended import create_access_token, get_jwt_identity

from ..models import ROLE_CHOICES, SHOP_TYPES, Business, User
from ..utils.permissions import role_required

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")
bcrypt = Bcrypt()
EMAIL_PATTERN = re.compile(r"^[A-Za-z0-9._%+-]+@[\w-]+(?:\.[\w-]+)+$")


def _json_body():
    return request.get_json(silent=True) or {}


@auth_bp.post("/login")
def login():
    data = _json_body()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password")
    if not email or not password:
        return jsonify(status=False, message="Email and password are required."), 400

    user = User.objects(email=email, is_active=True).first()
    if not user or not bcrypt.check_password_hash(user.password_hash, password):
        return jsonify(status=False, message="Invalid email or password."), 401

    token = create_access_token(
        identity=str(user.id), additional_claims={"role": user.role}
    )
    return jsonify(
        status=True,
        access_token=token,
        user={"id": str(user.id), "name": user.full_name, "role": user.role},
    )


@auth_bp.post("/create")
def create():
    """Create an organizer and its business using the current MongoEngine models."""
    data = _json_body()
    username = str(data.get("username", "")).strip().lower()
    full_name = str(data.get("name") or data.get("username") or "").strip()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password")
    business_name = str(data.get("business_name") or data.get("bname") or "").strip()
    shop_type = data.get("shop_type", "other")

    if not all((username, full_name, email, password, business_name)):
        return jsonify(status=False, message="Username, name, email, password, and business_name are required."), 400
    if len(username) < 3 or not EMAIL_PATTERN.fullmatch(email):
        return jsonify(status=False, message="Enter a valid username and email."), 400
    if shop_type not in SHOP_TYPES:
        return jsonify(status=False, message="Invalid shop_type."), 400
    if User.objects(email=email).first() or User.objects(username=username).first():
        return jsonify(status=False, message="Email or username is already registered."), 409

    user = User(
        email=email,
        username=username,
        full_name=full_name,
        organization_name=business_name,
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        role="organizer",
    )
    user.save()
    business = Business(
        owner=user,
        name=business_name,
        shop_type=shop_type,
        venue_id=str(data.get("venue_id") or "nye-waterfront"),
    )
    try:
        business.save()
    except Exception:
        user.delete()
        raise
    return jsonify(status=True, message="Account created successfully."), 201


@auth_bp.post("/register")
@role_required("organizer", "admin")
def register():
    data = _json_body()
    username = str(data.get("username", "")).strip().lower()
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password")
    role = data.get("role", "vendor")
    if not all((username, name, email, password)):
        return jsonify(status=False, message="Username, name, email, and password are required."), 400
    if role not in ROLE_CHOICES or role == "admin":
        return jsonify(status=False, message="Invalid account role."), 400
    if not EMAIL_PATTERN.fullmatch(email) or len(username) < 3:
        return jsonify(status=False, message="Enter a valid username and email."), 400
    if User.objects(email=email).first() or User.objects(username=username).first():
        return jsonify(status=False, message="Email or username is already registered."), 409

    owner = User.objects(id=get_jwt_identity()).first()
    if not owner:
        return jsonify(status=False, message="Account not found."), 401
    user = User(
        email=email,
        username=username,
        full_name=name,
        organization_name=owner.organization_name,
        assigned_venue_ids=list(owner.assigned_venue_ids),
        password_hash=bcrypt.generate_password_hash(password).decode("utf-8"),
        role=role,
    )
    user.save()
    return jsonify(status=True, message="Account created successfully."), 201
