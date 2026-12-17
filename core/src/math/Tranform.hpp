#pragma once

#include "Vector2.hpp"
namespace math {
    struct Transform {
        Vector2 position{0.f, 0.f};
        Vector2 rotation{0.f, 0.f};
    };
}
