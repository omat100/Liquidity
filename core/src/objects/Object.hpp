#pragma once

#include "../math/Tranform.hpp"

namespace object {
    class Object {
        private:
            math::Transform transform;
        protected:
            Object(math::Transform transform)
            : transform(transform) {}
        public:
            math::Vector2 getPosition() const;
            void setPosition(math::Vector2 position);

            math::Vector2 getRotation() const;
            void setRotation(math::Vector2 rotation);
    };
}
