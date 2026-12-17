#include "Navigation.hpp"

#include <queue>
#include <vector>
#include <limits>
#include <algorithm>

// Ive used A* here
// getting the nearest node is added need to avoid snapping

namespace navigation {
    size_t Navigation::getNearestNode(const math::Vector2& position) const {
        const auto& nodes = road.getNodes();

        if (nodes.empty()) return nodes.size();

        size_t nearest = 0;
        float minDistance = math::distance(position, nodes[0].position);

        for (size_t i = 1; i < nodes.size(); i++) {
            float currentDistance = math::distance(position, nodes[i].position);

            if (currentDistance < minDistance) {
                minDistance = currentDistance;
                nearest = i;
            }
        }
        return nearest;
    }
    std::vector<size_t> Navigation::findPath(size_t start, size_t destination) const {
        const auto& nodes = road.getNodes();
        const auto& edges = road.getEdges();

        if (start >= nodes.size() || destination >= nodes.size()) return {};

        if (start == destination) return {start};

        const float INF = std::numeric_limits<float>::infinity();

        std::vector<float> gScore(nodes.size(), INF);
        std::vector<size_t> cameFrom(nodes.size(), nodes.size());
        std::vector<bool> visited(nodes.size(), false);

        auto heuristic = [&](size_t a, size_t b) {
            const auto& p1 = nodes[a].position;
            const auto& p2 = nodes[b].position;
            return math::distance(p1, p2);
        };

        using Entry = std::pair<float, size_t>;

        std::priority_queue<Entry, std::vector<Entry>, std::greater<Entry>> openSet;

        std::vector<std::vector<size_t>> edgesFrom(nodes.size());
        for (size_t i = 0; i < edges.size(); ++i) edgesFrom[edges[i].from].push_back(i);

        gScore[start] = 0.0f;
        openSet.push({heuristic(start, destination), start});

        while (!openSet.empty()) {
            size_t current = openSet.top().second;

            openSet.pop();

            if (visited[current]) continue;
            visited[current] = true;
            if (current == destination) {
                std::vector<size_t> path;
                while (current != nodes.size()) {
                    path.push_back(current);
                    current = cameFrom[current];
                }
                std::reverse(path.begin(), path.end());
                return path;
            }

            for (size_t edgeIndex : edgesFrom[current]) {
                const auto& edge = edges[edgeIndex];
                size_t neighbor = edge.to;
                if (visited[neighbor]) continue;
                float tentativeG = gScore[current] + edge.distance;

                if (tentativeG < gScore[neighbor]) {
                    cameFrom[neighbor] = current;
                    gScore[neighbor] = tentativeG;

                    float fScore = tentativeG + heuristic(neighbor, destination);
                    openSet.push({fScore, neighbor});
                }
            }
        }
        return {};
    }
}
