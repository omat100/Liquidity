#include "Road.hpp"
#include <algorithm>
#include <cmath>
#include <limits>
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
        blocks.clear();
    }

    void Road::addBlock(math::Vector2 min, math::Vector2 max) {
        blocks.push_back({min, max});
    }

    // adds a node on every free block corner and joins all nodes that see each other
    void Road::connectBlocks() {
        const float gap = 0.2f;
        for (const Block& block : blocks) {
            const math::Vector2 corners[] = {
                {block.min.x - gap, block.min.y - gap}, {block.max.x + gap, block.min.y - gap},
                {block.min.x - gap, block.max.y + gap}, {block.max.x + gap, block.max.y + gap}};
            for (const auto& corner : corners) {
                if (!isBlocked(corner)) connectPoint(corner);
            }
        }
    }

    size_t Road::connectPoint(math::Vector2 position) {
        const size_t id = nodes.size();
        addNode(position);
        for (size_t i = 0; i < id; ++i) {
            if (isClear(nodes[i].position, position)) addEdge(i, id);
        }
        return id;
    }

    bool Road::isBlocked(const math::Vector2& position) const {
        for (const Block& block : blocks) {
            if (block.contains(position)) return true;
        }
        return false;
    }

    // same, but the block around the goal may be entered
    bool Road::isBlocked(const math::Vector2& position, const math::Vector2& goal) const {
        for (const Block& block : blocks) {
            if (block.contains(position) && !block.contains(goal)) return true;
        }
        return false;
    }

    // true when the step leads into a block the person is not already in
    bool Road::isEntering(const math::Vector2& from, const math::Vector2& to, const math::Vector2& goal) const {
        for (const Block& block : blocks) {
            if (block.contains(to) && !block.contains(from) && !block.contains(goal)) return true;
        }
        return false;
    }

    // blocks around either end are skipped so people can enter and leave them
    bool Road::isClear(const math::Vector2& from, const math::Vector2& to) const {
        const math::Vector2 delta = to - from;
        for (const Block& block : blocks) {
            if (block.contains(from) || block.contains(to)) continue;

            float enter = 0.0f, leave = 1.0f;
            bool hit = true;
            auto clip = [&](float start, float move, float low, float high) {
                if (std::fabs(move) < 1e-6f) {
                    if (start <= low || start >= high) hit = false;
                    return;
                }
                const float a = (low - start) / move;
                const float b = (high - start) / move;
                enter = std::max(enter, std::min(a, b));
                leave = std::min(leave, std::max(a, b));
            };
            clip(from.x, delta.x, block.min.x, block.max.x);
            clip(from.y, delta.y, block.min.y, block.max.y);
            if (hit && enter < leave) return false;
        }
        return true;
    }

    math::Vector2 Road::getNearestFree(const math::Vector2& position) const {
        if (!isBlocked(position)) return position;

        math::Vector2 nearest = position;
        float minDistance = std::numeric_limits<float>::infinity();
        for (const Block& block : blocks) {
            const float x = std::clamp(position.x, block.min.x, block.max.x);
            const float y = std::clamp(position.y, block.min.y, block.max.y);
            const math::Vector2 sides[] = {{block.min.x, y}, {block.max.x, y}, {x, block.min.y}, {x, block.max.y}};
            for (const auto& side : sides) {
                const float currentDistance = math::distance(position, side);
                if (currentDistance < minDistance && !isBlocked(side)) {
                    minDistance = currentDistance;
                    nearest = side;
                }
            }
        }
        return nearest;
    }

    const std::vector<Node>& Road::getNodes() const { return nodes; }
    const std::vector<Edge>& Road::getEdges() const { return edges; }
}
