from mongoengine import (
    Document,
    StringField,
    DateTimeField,
    ReferenceField,
    EmailField
)
from datetime import datetime, timezone


class User(Document):
    ROLES = ("OWNER", "ADMIN", "MANAGER", "ANALYST")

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
