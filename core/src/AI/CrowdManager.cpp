#include "CrowdManager.hpp"
#include "ShopManager.hpp"
#include "../navigation/Navigation.hpp"
#include "../navigation/Road.hpp"

namespace ai{
    void CrowdManager::addPerson(std::unique_ptr<object::People> person) {
        if (person && person->getTarget() != nullptr) {
            person->clearTarget();
        }
        people.push_back(std::move(person));
    }
    size_t CrowdManager::getTotalPeople() {
        return people.size();
    }
    void CrowdManager::reset() { people.clear(); }
    std::unique_ptr<object::People> CrowdManager::transferPerson(size_t index) {
        if (index >= people.size()) {
            return nullptr;
        }
        auto person = std::move(people[index]);
        people.erase(people.begin() + index);
        return person;
    }
    void CrowdManager::assignShop(size_t index, object::Building* building, const navigation::Road& road) {
        if (index >= people.size() || !people[index] || !building) return;

        object::People* person = people[index].get();
        navigation::Navigation navigation(road);
        const auto& nodes = road.getNodes();
        std::vector<math::Vector2> route;

        if (!nodes.empty()) {
            const size_t startNode = navigation.getNearestNode(person->getPosition());
            const size_t destinationNode = navigation.getNearestNode(building->getPosition());
            std::vector<size_t> nodePath = navigation.findPath(startNode, destinationNode);

            if (nodePath.empty()) nodePath.push_back(startNode);

            for (size_t nodeId : nodePath) {
                if (nodeId < nodes.size()) route.push_back(nodes[nodeId].position);
            }
        }

        route.push_back(building->getPosition());
        person->assignBuilding(building, std::move(route));
    }
    void CrowdManager::assignRandomShop(size_t index, const navigation::Road& road) {
        object::Building* building = ShopManager::getInstance().getRandomShop();
        if (!building) return;
        assignShop(index, building, road);
    }
    void CrowdManager::assignRandomShops(const navigation::Road& road) {
        for (size_t i = 0; i < people.size(); ++i) {
            if (!people[i]) continue;

            if (people[i]->getTarget() != nullptr &&
                !ShopManager::getInstance().contains(people[i]->getTarget())) {
                people[i]->clearTarget();
            }

            if (people[i]->getTarget() == nullptr) {
                assignRandomShop(i, road);
            }
        }
    }
    void CrowdManager::update(float dt) {
        for (size_t i = 0; i < people.size();) {
            object::People* person = people[i].get();
            if (!person) {
                ++i;
                continue;
            }

            person->update(dt);

            if (person->hasArrived() && person->getTarget() != nullptr) {
                object::Building* building = person->getTarget();
                if (!ShopManager::getInstance().contains(building)) {
                    person->clearTarget();
                    ++i;
                    continue;
                }
                building->add(std::move(people[i]));
                if (i + 1 < people.size()) {
                    people[i] = std::move(people.back());
                }
                people.pop_back();
            } else {
                ++i;
            }
        }
    }
} // namespace ai
