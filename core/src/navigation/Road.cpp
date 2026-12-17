#include "Road.hpp"
#include <algorithm>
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

    bool Road::removeNode(size_t id) {
        if (id >= nodes.size()) return false;

        nodes.erase(nodes.begin() + static_cast<std::ptrdiff_t>(id));
        for (size_t i = 0; i < nodes.size(); ++i) nodes[i].id = i;

        std::vector<Edge> kept;
        kept.reserve(edges.size());
        for (Edge edge : edges) {
            if (edge.from == id || edge.to == id) continue;
            if (edge.from > id) --edge.from;
            if (edge.to > id) --edge.to;
            kept.push_back(edge);
        }
        edges = std::move(kept);
        return true;
    }

    bool Road::removeEdge(size_t from, size_t to) {
        const size_t before = edges.size();
        edges.erase(std::remove_if(edges.begin(), edges.end(),
            [&](const Edge& edge) {
                return (edge.from == from && edge.to == to) ||
                       (edge.from == to && edge.to == from);
            }), edges.end());
        return edges.size() != before;
    }

    void Road::clear() {
        nodes.clear();
        edges.clear();
    }

    const std::vector<Node>& Road::getNodes() const { return nodes; }
    const std::vector<Edge>& Road::getEdges() const { return edges; }
}
