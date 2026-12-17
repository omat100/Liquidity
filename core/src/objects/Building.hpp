#pragma once

#include "BuildingType.hpp"
#include "../math/Tranform.hpp"
#include "Object.hpp"
#include "People.hpp"
#include "Size.hpp"
#include <memory>
#include <deque>

namespace object {
    class Building : public Object{
        private:
            math::Transform transform;
            std::deque<std::unique_ptr<People>> queuePeople;
            Size bSize = Size::medium;
            BuildingType bType;
            float depth = 4.0f;
            float releaseTimer = randomDelay();

            float randomDelay() const;
        public:
            Building(BuildingType bType, math::Transform transform)
            : bType(bType), transform(transform), Object(transform) {}

            void update(float dt);
            void add(std::unique_ptr<People> person);
            void setSize(Size size) { bSize = size; }
            void setDepth(float newDepth) { depth = newDepth; }
            Size getSize() const { return bSize; }
            math::Vector2 getEntrance() const;
            const std::deque<std::unique_ptr<People>>& getQueue() const { return queuePeople; }
            void releaseAll();
            void clear() { queuePeople.clear(); }
    };
}
