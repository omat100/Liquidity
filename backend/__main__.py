from flask import Flask

from backend.src.auth.auth import auth_bp
from backend.src.routes.test import test_bp

app = Flask(__name__)

app.register_blueprint(test_bp)
app.register_blueprint(auth_bp)

if __name__ == "__main__":
    app.run(port=6050, debug=True)
