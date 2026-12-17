#pragma once

#include "Road.hpp"
#include <vector>
#include <cstddef>

namespace navigation {
    class Navigation {
    private:
        const Road& road;
    public:
        Navigation(const Road& road) : road(road) {}
        std::vector<size_t> findPath(size_t start, size_t destination) const;
        size_t getNearestNode(const math::Vector2& position) const;
    };
}
