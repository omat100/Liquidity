#include "CrowdManager.hpp"
namespace ai{
    void CrowdManager::addPerson(std::unique_ptr<object::People> person) {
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
} // namespace ai
