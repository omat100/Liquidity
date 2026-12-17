#include "Object.hpp"

math::Vector2 object::Object::getPosition() const { return transform.position; }
void object::Object::setPosition(math::Vector2 position) {transform.position = position; }

math::Vector2 object::Object::getRotation() const { return transform.rotation; }
void object::Object::setRotation(math::Vector2 rotation) {transform.rotation = rotation; }
