#include "Navigation.hpp"

#include <queue>
#include <vector>
#include <limits>
#include <algorithm>

// Ive used A* here
// Need some algo for getting to the nearest node as well

namespace navigation {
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

            for (const auto& edge : edges) {
                if (edge.from != current) continue;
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
