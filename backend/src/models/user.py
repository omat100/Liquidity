from datetime import datetime, timezone

from bson import ObjectId
from mongoengine import (
    DateTimeField,
    Document,
    EmailField,
    ObjectIdField,
    ReferenceField,
    StringField,
)

ROLES = ("OWNER", "ADMIN", "MANAGER", "ANALYST")
class User(Document):

    user_id = ObjectIdField(primary_key=True, db_field="_id", default=ObjectId)

    business_id = ReferenceField(
        "Business",
        required=True,
        reverse_delete_rule=2
    )

    name = StringField(required=True, max_length=120)
    email = EmailField(required=True, unique=True)

    password_hash = StringField(required=True)

    role = StringField(
        required=True,
        choices=ROLES,
        default="ANALYST"
    )

    meta = {
        "collection": "users",
        "indexes": [
            "business_id",
            "email",
            ("business_id", "role")
        ]
    }
