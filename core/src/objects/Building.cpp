#include "Building.hpp"
#include "../AI/CrowdManager.hpp"
#include "Size.hpp"

#include <random>

float object::Building::randomDelay() {
    static std::mt19937 rng(std::random_device{}());
    std::uniform_real_distribution<float> dist(1.0f, 4.0f);
    return dist(rng);
}
void object::Building::update(float dt) {
    if(queuePeople.empty()) return;
    releaseTimer -= dt;
    if(releaseTimer <= 0.0f){
        releaseTimer = randomDelay();
        int i = 0;
        switch (this->bSize) {
            case object::Size::small: {
                while (!queuePeople.empty() && i <= 2) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                    i++;
                }
                break;
            }
            case object::Size::medium: {
                while (!queuePeople.empty() && i <= 5) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                    i++;
                }
                break;
            }
            case object::Size::large: {
                while (!queuePeople.empty() && i <= 7) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                    i++;
                }
                break;
            }
            case object::Size::ultraLarge: {
                while (!queuePeople.empty() && i <= 10) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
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
        queuePeople.pop();
    }
}
void object::Building::add(std::unique_ptr<People> person) {
    queuePeople.push(std::move(person));
}
