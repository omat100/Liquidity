#pragma once

#include "BuildingType.hpp"
#include "../math/Tranform.hpp"
#include "Object.hpp"
#include "People.hpp"
#include "Size.hpp"
#include <memory>
#include <queue>

namespace object {
    class Building : public Object{
        private:
            math::Transform transform;
            std::queue<std::unique_ptr<People>> queuePeople;
            Size bSize = Size::medium;
            BuildingType bType;
            float releaseTimer = randomDelay();

            static float randomDelay();
        public:
            Building(BuildingType bType, math::Transform transform)
            : bType(bType), transform(transform), Object(transform) {}

            void update(float dt);
            void add(std::unique_ptr<People> person);
            void setSize(Size size) { bSize = size; }
            void releaseAll();
            void clear() { queuePeople = {}; }
    };
}
