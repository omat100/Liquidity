#pragma once

#include "Object.hpp"
namespace object {
    class People : public Object{
        private:
            math::Transform transform;
        public:
            People(math::Transform transform)
            : transform(transform), Object(transform) {}
    };
}
