cmake_minimum_required(VERSION 3.16)

project(WinterHacks)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(Threads REQUIRED)

add_executable(WinterHacks
    src/main.cpp
    src/AI/CrowdManager.cpp
    src/AI/ShopManager.cpp
    src/math/Vector2.cpp
    src/navigation/Navigation.cpp
    src/navigation/Road.cpp
    src/objects/Building.cpp
    src/objects/Object.cpp
    src/objects/People.cpp
    src/networking/WebSocketServer.cpp
    src/networking/SimulationController.cpp
    src/networking/Json.cpp
)

target_link_libraries(WinterHacks PRIVATE Threads::Threads)
