import type { CedarViolation, Obstacle, ValidationResult, VenueLayout } from '#lib/types/markettwin.js';

function rectDistM(a: Obstacle, b: Obstacle): number {
	const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0);
	const dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0);
	return Math.hypot(dx, dy);
}

function pointRectDistM(px: number, py: number, r: Obstacle): number {
	const cx = Math.max(r.x, Math.min(px, r.x + r.w));
	const cy = Math.max(r.y, Math.min(py, r.y + r.h));
	return Math.hypot(px - cx, py - cy);
}

/**
 * Mirrors services/sim-rust/policies/safety.cedar rules 1–5 for instant client feedback
 * and offline resilience. Live backend calls POST /validate-layout when configured.
 */
export function validateLayoutLocal(layout: VenueLayout): ValidationResult {
	const closedSet = new Set(layout.scenario.closedExitIds);
	const openExits = layout.exits.filter((e) => !closedSet.has(e.id));
	const openEmergencyExits = openExits.filter((e) => e.isEmergency);
	const heaters = layout.obstacles.filter((o) => o.type === 'heater_tent');

	const violations: CedarViolation[] = [];

	// Rule 1: >= 2 open exits total
	if (openExits.length < 2) {
		const closedIds = layout.exits.filter((e) => closedSet.has(e.id)).map((e) => e.id);
		violations.push({
			ruleId: 'cedar_rule_1_min_exits',
			message: `At least 2 exits must stay open (currently ${openExits.length} open).`,
			objectIds: closedIds
		});
	}

	// Rule 2: >= 1 open emergency exit
	if (openEmergencyExits.length < 1) {
		const emergIds = layout.exits.filter((e) => e.isEmergency).map((e) => e.id);
		violations.push({
			ruleId: 'cedar_rule_2_emergency_exit',
			message: 'Cannot close the last emergency exit.',
			objectIds: emergIds
		});
	}

	// Rule 3: Minimum 3.0 m (300 cm) fire / ADA aisle between obstacles
	let minAisleCm = Number.POSITIVE_INFINITY;
	const tightAisleIds = new Set<string>();
	for (let i = 0; i < layout.obstacles.length; i++) {
		for (let j = i + 1; j < layout.obstacles.length; j++) {
			const a = layout.obstacles[i];
			const b = layout.obstacles[j];
			const cm = Math.round(rectDistM(a, b) * 100);
			if (cm < minAisleCm) minAisleCm = cm;
			if (cm < 300) {
				tightAisleIds.add(a.id);
				tightAisleIds.add(b.id);
			}
		}
	}
	if (!Number.isFinite(minAisleCm)) minAisleCm = 9999;
	if (minAisleCm < 300) {
		violations.push({
			ruleId: 'cedar_rule_3_min_aisle',
			message: `Aisle width ${(minAisleCm / 100).toFixed(2)} m is under the 3.00 m fire/ADA minimum.`,
			objectIds: Array.from(tightAisleIds)
		});
	}

	// Rule 4: Heater tents >= 2.5 m (250 cm) from stalls / stages
	let minHeaterCm = Number.POSITIVE_INFINITY;
	const heaterIds = new Set<string>();
	for (const h of heaters) {
		for (const o of layout.obstacles) {
			if (o.id === h.id || (o.type !== 'stall' && o.type !== 'stage')) continue;
			const cm = Math.round(rectDistM(h, o) * 100);
			if (cm < minHeaterCm) minHeaterCm = cm;
			if (cm < 250) {
				heaterIds.add(h.id);
				heaterIds.add(o.id);
			}
		}
	}
	if (!Number.isFinite(minHeaterCm)) minHeaterCm = 9999;
	if (heaters.length > 0 && minHeaterCm < 250) {
		violations.push({
			ruleId: 'cedar_rule_4_heater_clearance',
			message: `Heater tent clearance ${(minHeaterCm / 100).toFixed(2)} m is under the 2.50 m safety buffer.`,
			objectIds: Array.from(heaterIds)
		});
	}

	// Rule 5: >= 4.0 m (400 cm) staging clearance inside every open exit
	let minExitCm = Number.POSITIVE_INFINITY;
	const blockedExitIds = new Set<string>();
	for (const exit of openExits) {
		for (const obs of layout.obstacles) {
			const cm = Math.round(pointRectDistM(exit.x, exit.y, obs) * 100);
			if (cm < minExitCm) minExitCm = cm;
			if (cm < 400) {
				blockedExitIds.add(exit.id);
				blockedExitIds.add(obs.id);
			}
		}
	}
	if (!Number.isFinite(minExitCm)) minExitCm = 9999;
	if (minExitCm < 400) {
		violations.push({
			ruleId: 'cedar_rule_5_exit_clearance',
			message: `Exit staging clearance ${(minExitCm / 100).toFixed(2)} m is under the 4.00 m minimum.`,
			objectIds: Array.from(blockedExitIds)
		});
	}

	return {
		allowed: violations.length === 0,
		metrics: {
			openExitCount: openExits.length,
			openEmergencyExitCount: openEmergencyExits.length,
			minAisleWidthCm: minAisleCm,
			hasHeater: heaters.length > 0,
			minHeaterClearanceCm: minHeaterCm,
			minExitClearanceCm: minExitCm
		},
		violations
	};
}