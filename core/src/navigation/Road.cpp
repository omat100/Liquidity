#include "Road.hpp"
#include <stdexcept>

namespace navigation {

    void Road::addNode(math::Vector2 position) {
        nodes.push_back({nodes.size(),position});
    }

    void Road::addEdge(size_t from, size_t to) {
        if (from >= nodes.size() || to >= nodes.size())
            throw std::out_of_range("Invalid node ID");

        const auto& a = nodes[from].position;
        const auto& b = nodes[to].position;

        float dx = b.x - a.x;
        float dy = b.y - a.y;
        float distance = math::distance(a, b);

        // this adds bidirectional road
        // Kuch bhi hua toh yeh push_back dekhna
        edges.push_back({from, to, distance});
        edges.push_back({to, from, distance});
    }

    const std::vector<Node>& Road::getNodes() const { return nodes; }

    const std::vector<Edge>& Road::getEdges() const { return edges; }
}
