#include "Building.hpp"
#include "../AI/CrowdManager.hpp"
#include "Size.hpp"

#include <random>

float object::Building::randomDelay() const {
    static std::mt19937 rng(std::random_device{}());
    const bool slow = bSize != object::Size::ultraLarge;
    std::uniform_real_distribution<float> dist(slow ? 4.0f : 1.0f, slow ? 8.0f : 4.0f);
    return dist(rng);
}
math::Vector2 object::Building::getEntrance() const {
    if(bSize == object::Size::ultraLarge) return getPosition();
    return getPosition() + math::Vector2{0.0f, depth / 2.0f + 0.5f};
}
void object::Building::update(float dt) {
    if(queuePeople.empty()) return;
    if(bSize != object::Size::ultraLarge){
        // everyone waiting stands in front of the building in rows of 5
        for (size_t i = 0; i < queuePeople.size(); ++i) {
            const math::Vector2 offset{(static_cast<float>(i % 5) - 2.0f) * 0.7f, static_cast<float>(i / 5) * 0.7f};
            queuePeople[i]->assignBuilding(this, {getEntrance() + offset});
            queuePeople[i]->update(dt);
        }
    }
    releaseTimer -= dt;
    if(releaseTimer <= 0.0f){
        releaseTimer = randomDelay();
        int i = 0;
        switch (this->bSize) {
            case object::Size::small: {
                while (!queuePeople.empty() && i <= 2) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop_front();
                    i++;
                }
                break;
            }
            case object::Size::medium: {
                while (!queuePeople.empty() && i <= 5) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop_front();
                    i++;
                }
                break;
            }
            case object::Size::large: {
                while (!queuePeople.empty() && i <= 7) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop_front();
                    i++;
                }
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
void object::Building::releaseAll() {
    while (!queuePeople.empty()) {
        ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
        queuePeople.pop_front();
    }
}
void object::Building::add(std::unique_ptr<People> person) {
    queuePeople.push_back(std::move(person));
}
