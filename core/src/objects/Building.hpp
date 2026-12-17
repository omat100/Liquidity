#pragma once

#include "BuildingType.hpp"
#include "../math/Tranform.hpp"
#include "Object.hpp"

namespace object {
    class Building : public Object{
        private:
            math::Transform transform;
            BuildingType bType;
        public:
            Building(BuildingType bType, math::Transform transform)
            : bType(bType), transform(transform), Object(transform) {}
    };
}
