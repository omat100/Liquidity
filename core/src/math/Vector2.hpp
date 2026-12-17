#pragma once

namespace math {
    struct Vector2 {
        float x, y;
    };
    Vector2 operator+(const Vector2& a, const Vector2&b);
    Vector2 operator-(const Vector2& a, const Vector2&b);
    Vector2 scalar(const Vector2& vector, const float scale);
    float distance(const Vector2& a, const Vector2& b);
    float magnitude(const Vector2& vector);
    Vector2 unitVector(const Vector2& vector);
}
