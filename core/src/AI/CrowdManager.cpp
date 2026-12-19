#include "CrowdManager.hpp"
#include "ShopManager.hpp"
#include "../navigation/Navigation.hpp"
#include "../navigation/Road.hpp"

#include <algorithm>
#include <cmath>

namespace ai{
    CrowdManager* CrowdManager::current = nullptr;

    namespace {
        const float bodyWidth = 0.6f;
        const float lookAhead = 1.4f;

        // bends the step a person just took around others, without entering a block
        void avoidOthers(object::People* person, const math::Vector2& before, const navigation::Road& road,
                         const std::vector<const object::People*>& others) {
            const math::Vector2 step = person->getPosition() - before;
            const float length = math::magnitude(step);
            if (length < 1e-5f) return;

            const math::Vector2 forward = math::unitVector(step);
            const math::Vector2 right{-forward.y, forward.x};
            float turn = 0.0f;
            for (const object::People* other : others) {
                if (other == person) continue;
                const math::Vector2 offset = other->getPosition() - before;
                const float ahead = offset.x * forward.x + offset.y * forward.y;
                const float beside = offset.x * right.x + offset.y * right.y;
                if (ahead <= 0.0f || ahead > lookAhead || std::fabs(beside) > bodyWidth) continue;
                const float direction = std::fabs(beside) < 0.1f ? person->getSide() : (beside > 0.0f ? -1.0f : 1.0f);
                turn += direction * 2.0f * (1.0f - ahead / lookAhead);
            }
            turn = std::clamp(turn, -2.0f, 2.0f);
            math::Vector2 after = before + math::scalar(math::unitVector(forward + math::scalar(right, turn)), length);

            const float space = person->isSqueezing() ? bodyWidth / 2.0f : bodyWidth;
            math::Vector2 push{0.0f, 0.0f};
            for (const object::People* other : others) {
                if (other == person) continue;
                const math::Vector2 away = after - other->getPosition();
                const float distance = math::magnitude(away);
                if (distance >= space) continue;
                const math::Vector2 direction = distance < 1e-3f ? right : math::unitVector(away);
                push = push + math::scalar(direction, space - distance);
            }
            const float pushLength = math::magnitude(push);
            if (pushLength > 1e-5f) {
                after = after + math::scalar(math::unitVector(push), std::min(pushLength, length * 1.5f));
            }

            const math::Vector2 goal = person->getGoal();
            if (road.isEntering(before, after, goal)) {
                // slide along the side of the block
                const math::Vector2 alongX{before.x + std::copysign(length, after.x - before.x), before.y};
                const math::Vector2 alongY{before.x, before.y + std::copysign(length, after.y - before.y)};
                if (!road.isEntering(before, alongY, goal)) after = alongY;
                else if (!road.isEntering(before, alongX, goal)) after = alongX;
                else after = before;
            }
            person->setPosition(after);
        }
    }

    const navigation::Road& CrowdManager::roadFor(const object::People* person, const navigation::Road& road) const {
        return person->isStaff() && staffRoad ? *staffRoad : road;
    }
    bool CrowdManager::isAllowed(const object::People* person, const math::Vector2& position) const {
        for (const auto& zone : person->isStaff() ? staffZones : visitorZones) {
            if (zone.contains(position)) return false;
        }
        return true;
    }

    void CrowdManager::addPerson(std::unique_ptr<object::People> person) {
        if (person && person->getTarget() != nullptr) {
            person->clearTarget();
        }
        people.push_back(std::move(person));
    }
    size_t CrowdManager::getTotalPeople() {
        return people.size();
    }
    void CrowdManager::reset() {
        people.clear();
        sendEmOut = false;
    }
    std::unique_ptr<object::People> CrowdManager::transferPerson(size_t index) {
        if (index >= people.size()) {
            return nullptr;
        }
        auto person = std::move(people[index]);
        people.erase(people.begin() + index);
        return person;
    }
    // the way from start to destination around everything in between
    static std::vector<math::Vector2> routeTo(const math::Vector2& start, const math::Vector2& destination,
                                              const navigation::Road& road) {
        std::vector<math::Vector2> route;

        if (!road.isClear(start, destination)) {
            navigation::Road map = road;
            const size_t startNode = map.connectPoint(start);
            const size_t destinationNode = map.connectPoint(destination);
            navigation::Navigation navigation(map);
            for (size_t nodeId : navigation.findPath(startNode, destinationNode)) {
                route.push_back(map.getNodes()[nodeId].position);
            }
        }

        if (route.empty()) route.push_back(destination);
        return route;
    }
    void CrowdManager::assignShop(size_t index, object::Building* building, const navigation::Road& road) {
        if (index >= people.size() || !people[index] || !building) return;
        object::People* person = people[index].get();
        // a shop in a zone they may not enter is not for them, they get another one later
        if (!isAllowed(person, building->getEntrance())) return;
        person->assignBuilding(building, routeTo(person->getPosition(), building->getEntrance(), roadFor(person, road)));
    }
    void CrowdManager::sendOut(size_t index, const math::Vector2& gate, const navigation::Road& road) {
        if (index >= people.size() || !people[index]) return;
        object::People* person = people[index].get();
        person->leaveBy(routeTo(person->getPosition(), gate, roadFor(person, road)));
    }
    void CrowdManager::assignRandomShop(size_t index, const navigation::Road& road) {
        if (index >= people.size() || !people[index]) return;
        // a few tries for a shop this person may walk up to
        for (int tries = 0; tries < 8; ++tries) {
            object::Building* building = ShopManager::getInstance().getRandomShop();
            if (!building) return;
            if (!isAllowed(people[index].get(), building->getEntrance())) continue;
            assignShop(index, building, road);
            return;
        }
    }
    void CrowdManager::assignRandomShops(const navigation::Road& road) {
        for (size_t i = 0; i < people.size(); ++i) {
            if (!people[i] || people[i]->isLeaving()) continue;

            if (people[i]->getTarget() != nullptr &&
                !ShopManager::getInstance().contains(people[i]->getTarget())) {
                people[i]->clearTarget();
            }

            if (people[i]->getTarget() == nullptr) {
                assignRandomShop(i, road);
            }
        }
    }
    // after the layout changed: new routes for everyone whose way is blocked or whose target moved
    void CrowdManager::reroute(const navigation::Road& road) {
        for (size_t i = 0; i < people.size(); ++i) {
            if (!people[i]) continue;
            object::People* person = people[i].get();
            const bool inside = ShopManager::getInstance().isInsideShop(person->getPosition());
            const navigation::Road& way = roadFor(person, road);
            // nobody stays in a shop or a zone that was put where they stand
            if (inside || !isAllowed(person, person->getPosition())) {
                person->setPosition(way.getNearestFree(person->getPosition()));
            }
            if (person->isLeaving()) {
                if (!person->hasArrived()) sendOut(i, person->getGoal(), road);
                continue;
            }

            object::Building* building = person->getTarget();
            if (!ShopManager::getInstance().contains(building)) continue;

            bool blocked = inside || math::distance(person->getGoal(), building->getEntrance()) > 0.01f;
            math::Vector2 position = person->getPosition();
            for (const auto& waypoint : person->getRoute()) {
                if (way.isBlocked(waypoint, person->getGoal()) || !way.isClear(position, waypoint)) blocked = true;
                position = waypoint;
            }
            if (blocked) assignShop(i, building, road);
        }
    }
    void CrowdManager::update(float dt, const navigation::Road& road, const std::vector<const object::People*>& others) {
        for (size_t i = 0; i < people.size();) {
            object::People* person = people[i].get();
            if (!person) {
                ++i;
                continue;
            }

            const math::Vector2 before = person->getPosition();
            person->update(dt);
            avoidOthers(person, before, roadFor(person, road), others);

            // near is enough, others may be standing on the exact entrance
            if ((person->hasArrived() || person->isNearGoal()) && person->getTarget() != nullptr) {
                object::Building* building = person->getTarget();
                if (!ShopManager::getInstance().contains(building)) {
                    person->clearTarget();
                    ++i;
                    continue;
                }
                if (person->isStaff()) {
                    // stay to repair a closed building, otherwise walk on to the next one
                    if (building->isOpen()) assignRandomShop(i, road);
                    ++i;
                    continue;
                }
                if (!building->canJoin(*person)) {
                    if (!building->hasSpace()) assignRandomShop(i, road);
                    ++i;
                    continue;
                }
                building->add(std::move(people[i]));
                if (i + 1 < people.size()) {
                    people[i] = std::move(people.back());
                }
                people.pop_back();
            } else {
                if (person->isStuck(dt) && ShopManager::getInstance().contains(person->getTarget())) {
                    assignShop(i, person->getTarget(), road);
                }
                ++i;
            }
        }
    }
} // namespace ai
