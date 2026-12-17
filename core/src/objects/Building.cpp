#include "Building.hpp"
#include "../AI/CrowdManager.hpp"
#include "Size.hpp"

void object::Building::update(float dt) {
    if(queuePeople.empty()) return;
    if(!dt%1000){
        int i = 0;
        switch (this->bSize) {
            case object::Size::small: {
                while (!queuePeople.empty() && i <= 2) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                    i++;
                }
            }
            case object::Size::medium: {
                while (!queuePeople.empty() && i <= 5) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                    i++;
                }
            }
            case object::Size::large: {
                while (!queuePeople.empty() && i <= 7) {
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                    i++;
                }
            }
            default: {
                while (!queuePeople.empty()){
                    ai::CrowdManager::getInstance().addPerson(std::move(queuePeople.front()));
                    queuePeople.pop();
                }
            }
        }
    }
}
void object::Building::add(std::unique_ptr<People> person) {
    queuePeople.push(std::move(person));
}
