#include "Vector2.hpp"
#include <cmath>

namespace math {
    Vector2 operator+(const Vector2& a, const Vector2&b){
        return Vector2{a.x + b.x, a.y + b.y};
    }
    Vector2 operator-(const Vector2& a, const Vector2&b){
        return Vector2{a.x - b.x, a.y - b.y};
    }
    Vector2 scalar(const Vector2& vector, const float scale){
        return Vector2{vector.x * scale, vector.y * scale};
    }
    float distance(const Vector2& a, const Vector2& b){
        return std::sqrtf(std::powf(a.y - b.y, 2) + std::powf(a.x - b.x, 2));
    }
    float magnitude(const Vector2& vector){
        return std::sqrtf(vector.x * vector.x + vector.y * vector.y);
    }
    Vector2 unitVector(const Vector2& vector) {
        float mag = magnitude(vector);
        if (mag == 0) return {0.f, 0.f};
        return {vector.x / mag, vector.y / mag};
    }
}
