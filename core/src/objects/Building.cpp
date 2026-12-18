#include "Building.hpp"
#include "../AI/CrowdManager.hpp"
#include "Size.hpp"

#include <algorithm>
#include <cmath>
#include <random>

float object::Building::randomDelay() const {
    static std::mt19937 rng(std::random_device{}());
    const bool slow = bSize != object::Size::ultraLarge;
    std::uniform_real_distribution<float> dist(slow ? 4.0f : 1.0f, slow ? 8.0f : 4.0f);
    return dist(rng);
}
// 0 is the head of the line, -1 the exit and maxLine the entrance
math::Vector2 object::Building::getSpot(int index) const {
    return getPosition() + math::Vector2{static_cast<float>(index) * lineGap - 1.5f, depth / 2.0f + 0.5f};
}
math::Vector2 object::Building::getEntrance() const {
    if(bSize == object::Size::ultraLarge) return getPosition();
    return getSpot(maxLine);
}
bool object::Building::isInside(const math::Vector2& position) const {
    const math::Vector2 offset = position - getPosition();
    return std::fabs(offset.x) < width / 2.0f + margin && std::fabs(offset.y) < depth / 2.0f + margin;
}
bool object::Building::hasSpace() const {
    if(!open) return false;
    return bSize == object::Size::ultraLarge || queuePeople.size() < static_cast<size_t>(maxLine);
}
bool object::Building::canJoin(const People& person) const {
    if(!open) return false;
    if(bSize == object::Size::ultraLarge || queuePeople.empty()) return true;
    return hasSpace() && queuePeople.back()->getPosition().x + lineGap <= person.getPosition().x;
}
void object::Building::update(float dt) {
    if(queuePeople.empty()) return;
    if(bSize != object::Size::ultraLarge){
        // one line along the front, nobody overtakes and served people leave past the head
        math::Vector2 spot = getSpot(serving > 0 ? -1 : 0);
        for (const auto& person : queuePeople) {
            // step into the line first, then move up
            const math::Vector2 position = person->getPosition();
            const bool inLine = std::fabs(position.y - spot.y) < 0.01f;
            person->walkTo({inLine ? std::min(spot.x, position.x) : position.x, spot.y}, dt);
            spot.x = person->getPosition().x + lineGap;
        }
        if(serving > 0){
            if(math::distance(queuePeople.front()->getPosition(), getExit()) < 0.01f){
                ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                queuePeople.pop_front();
                serving--;
                served++;
            }
            return;
        }
    }
    releaseTimer -= dt;
    if(releaseTimer <= 0.0f){
        releaseTimer = randomDelay();
        const int waiting = static_cast<int>(queuePeople.size());
        int i = 0;
        switch (this->bSize) {
            case object::Size::small: {
                serving = std::min(waiting, 3);
                break;
            }
            case object::Size::medium: {
                serving = std::min(waiting, 6);
                break;
            }
            case object::Size::large: {
                serving = std::min(waiting, 8);
                break;
            }
            case object::Size::ultraLarge: {
                while (!queuePeople.empty() && i <= 10) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop_front();
                    i++;
                }
                break;
            }
        }
    }
}
void object::Building::setOpen(bool newOpen) {
    open = newOpen;
    if(!open) releaseAll();
}
void object::Building::releaseAll() {
    serving = 0;
    while (!queuePeople.empty()) {
        ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
        queuePeople.pop_front();
    }
}
void object::Building::add(std::unique_ptr<People> person) {
    queuePeople.push_back(std::move(person));
}
