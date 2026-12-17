#pragma once

#include <vector>
#include <cstddef>
#include "../math/Vector2.hpp"

namespace navigation {

    struct Node {
        size_t id;
        math::Vector2 position;
    };

    struct Edge {
        size_t from;
        size_t to;
        float distance;
    };

    class Road {
    private:
        std::vector<Node> nodes;
        std::vector<Edge> edges;

    public:
        void addNode(math::Vector2 position);
        void addEdge(size_t from, size_t to);
        bool removeNode(size_t id);
        bool removeEdge(size_t from, size_t to);
        void clear();

        const std::vector<Node>& getNodes() const;
        const std::vector<Edge>& getEdges() const;
    };
}
