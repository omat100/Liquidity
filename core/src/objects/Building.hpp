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
            float width = 5.0f;
            float depth = 4.0f;
            int serving = 0;
            bool open = true;
            size_t served = 0;
            float releaseTimer = randomDelay();

            float randomDelay() const;
            math::Vector2 getSpot(int index) const;
        public:
            Building(BuildingType bType, math::Transform transform)
            : bType(bType), transform(transform), Object(transform) {}

            void update(float dt);
            void add(std::unique_ptr<People> person);
            void setSize(Size size) { bSize = size; }
            static constexpr int maxLine = 8;
            static constexpr float lineGap = 0.65f;
            static constexpr float margin = 0.35f; // free space people keep to the walls

            void setFootprint(float newWidth, float newDepth) { width = newWidth; depth = newDepth; }
            float getWidth() const { return width; }
            float getDepth() const { return depth; }
            Size getSize() const { return bSize; }
            bool isOpen() const { return open; }
            void setOpen(bool newOpen);
            size_t getServed() const { return served; }
            bool isInside(const math::Vector2& position) const;
            math::Vector2 getEntrance() const;
            math::Vector2 getExit() const { return getSpot(-1); }
            bool hasSpace() const;
            bool canJoin(const People& person) const;
            const std::deque<std::unique_ptr<People>>& getQueue() const { return queuePeople; }
            void releaseAll();
            void clear() { queuePeople.clear(); serving = 0; served = 0; }
    };
}
