import uuid

from mongoengine import (
    Document,
    EmailField,
    StringField,
    UUIDField,
)


class User(Document):
    meta = {  # noqa: RUF012
        "collection": "users",
        "indexes": [
            "email",
            "username",
            "role",
        ],
    }

    user_id = UUIDField(primary_key=True, default=uuid.uuid4)
    email = EmailField(required=True, unique=True)
    username = StringField(required=True, unique=True, min_length=3, max_length=50)
    password_hash = StringField(required=True)
