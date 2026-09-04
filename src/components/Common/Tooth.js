import React from 'react';
import { isConditionDone } from '../../data/toothConditions';
import { STATUS_COLORS, toCompletedPattern } from '../../data/toothPatterns';

/**
 * One tooth, drawn.
 *
 * The dental chart and the tooth picker each carried their own copy of these
 * layers, and the copies drifted three times in two days: a missing tooth was
 * a different grey on each screen, the picker offered a condition nothing
 * could set, and an implant replaced the tooth on the chart but sat on top of
 * it in the picker. Every one of those was the same mouth looking like two
 * different mouths depending on which screen was open.
 *
 * So the clinical drawing lives here once. What a condition looks like, which
 * layers an implant replaces, how a bridge pontic is shown — one answer, both
 * screens.
 *
 * What stays with each screen is the interaction chrome around the tooth: the
 * hover scale, the glow, and how selection is shown. Those differ because the
 * screens differ, not because they drifted. The chart fills the tooth behind
 * the artwork; the picker draws a ring on top, so that colour inside a tooth
 * keeps meaning "condition" while you are choosing teeth.
 */

/** A planned extraction has its own dark red, distinct from unfinished work. */
const EXTRACTION_PLANNED = '#991B1B';

/** Red for work still to do, green for work completed. */
const paint = (cond) =>
  isConditionDone(cond?.status) ? STATUS_COLORS.completed : STATUS_COLORS.incomplete;

/**
 * Everything about a tooth that changes how it is drawn, read once.
 *
 * Callers need some of this themselves — the group opacity, and which shape a
 * highlight should follow — so it is derived here rather than in each screen.
 */
export function toothState(toothData) {
  // Older charts stored a single condition as `status` with no conditions
  // list. The picker knew about that shape and the chart did not, so such a
  // tooth was drawn in one place and blank in the other. Normalised here, both
  // screens read it.
  const conditions = toothData?.conditions?.length
    ? toothData.conditions
    : toothData?.status
      ? [{ id: toothData.status, status: 'incomplete' }]
      : [];
  const by = (id) => conditions.find((c) => c.id === id);
  const bridge = by('bridge');
  return {
    missing: Boolean(by('missing')),
    implant: by('implant'),
    extraction: by('extraction'),
    filling: by('filling'),
    crown: by('crown'),
    rootCanal: by('rootCanal'),
    bridge,
    isAbutment: Boolean(bridge) && toothData?.bridgeRole === 'abutment',
    isPontic: Boolean(bridge) && toothData?.bridgeRole === 'pontic',
  };
}

/** A missing tooth is barely there; one marked for extraction is on its way out. */
export const toothOpacity = (state) => (state.missing ? 0.3 : state.extraction ? 0.6 : 1);

/**
 * The shape a highlight should trace. An implant replaces the tooth, so
 * tracing the outline of a tooth that is not drawn would float a ring around
 * empty space.
 */
export const highlightPath = (state, paths) =>
  state.implant ? paths.conditionImplant : paths.outline;

/**
 * @param {object} paths        the tooth's artwork, from TOOTH_PATHS
 * @param {object} toothData    { conditions, bridgeRole } as stored on the chart
 * @param {string} outline      'filled' draws the artwork's own heavy border;
 *                              'stroke' traces it thinly, for small teeth on a
 *                              dark panel where the heavy border overwhelms them
 * @param {string} outlineColor the stroke colour when outline is 'stroke'
 */
function Tooth({ paths, toothData, outline = 'filled', outlineColor = '#64748b' }) {
  if (!paths) return null;
  const s = toothState(toothData);

  // A crowned tooth and a bridge anchor are the same thing to look at: a
  // crown. Drawn once, so a tooth that is both is not painted twice and come
  // out darker than either alone.
  const crownWork = s.crown || (s.isAbutment ? s.bridge : null);

  return (
    <>
      {/* Root — an implant replaces the whole tooth, root and all. A bridge
          pontic is a false tooth slung between two anchors, so its root is
          faded: there is nothing in the bone beneath it. */}
      {!s.implant && paths.root && (
        <path
          d={paths.root.d}
          transform={paths.root.transform || undefined}
          fill={paths.root.fill || '#fff6d5'}
          fillRule="evenodd"
          opacity={s.isPontic ? 0.3 : 1}
        />
      )}

      {/* Crown — replaced by the implant too */}
      {!s.implant && paths.crown && (
        <path
          d={paths.crown.d}
          transform={paths.crown.transform || undefined}
          fill={paths.crown.fill || '#ffffff'}
          fillRule="evenodd"
        />
      )}

      {/* Each condition is drawn on the anatomy it affects, so a tooth that is
          both filled and crowned shows both. */}
      {s.filling && !s.missing && paths.conditionFilling && (
        <path
          d={paths.conditionFilling.d}
          transform={paths.conditionFilling.transform || undefined}
          fill={paint(s.filling)}
          fillRule="evenodd"
          fillOpacity={0.65}
          stroke={paint(s.filling)}
          strokeWidth="0.3"
        />
      )}

      {s.rootCanal && !s.missing && paths.conditionRootCanal && (
        <path
          d={paths.conditionRootCanal.d}
          transform={paths.conditionRootCanal.transform || undefined}
          fill={paint(s.rootCanal)}
          fillRule="evenodd"
          fillOpacity={0.65}
          stroke={paint(s.rootCanal)}
          strokeWidth="0.3"
        />
      )}

      {/* Crowns, and the anchors of a bridge — the artwork's red stripes,
          swapped for their green twin once the work is done. */}
      {crownWork && !s.missing && paths.conditionCrown && (
        <path
          d={paths.conditionCrown.d}
          transform={paths.conditionCrown.transform || undefined}
          fill={
            isConditionDone(crownWork.status)
              ? toCompletedPattern(paths.conditionCrown.fill) || STATUS_COLORS.completed
              : paths.conditionCrown.fill || STATUS_COLORS.incomplete
          }
          fillRule="evenodd"
          fillOpacity={0.65}
          stroke={paint(crownWork)}
          strokeWidth="0.3"
        />
      )}

      {s.implant && !s.missing && paths.conditionImplant && (
        <path
          d={paths.conditionImplant.d}
          transform={paths.conditionImplant.transform || undefined}
          fill={paint(s.implant)}
          fillRule="evenodd"
          fillOpacity={0.65}
          stroke={paint(s.implant)}
          strokeWidth="0.3"
        />
      )}

      {/* Marked for extraction — tinted, with a dashed border, so it reads as
          "going" rather than as another restoration. */}
      {s.extraction &&
        paths.outline &&
        (() => {
          const color = isConditionDone(s.extraction.status)
            ? STATUS_COLORS.completed
            : EXTRACTION_PLANNED;
          return (
            <g style={{ pointerEvents: 'none' }}>
              <path
                d={paths.outline.d}
                transform={paths.outline.transform || undefined}
                fill={color}
                fillRule="evenodd"
                fillOpacity={0.35}
              />
              <path
                d={paths.outline.d}
                transform={paths.outline.transform || undefined}
                fill="none"
                fillRule="evenodd"
                stroke={color}
                strokeWidth={paths.outline.transform ? '4' : '1.2'}
                strokeDasharray={paths.outline.transform ? '6,4' : '2,1.5'}
                strokeLinejoin="round"
                opacity={0.8}
              />
            </g>
          );
        })()}

      {/* Outline last, so the tooth's borders sit on top of the conditions. */}
      {!s.implant &&
        paths.outline &&
        (outline === 'filled' ? (
          <path
            d={paths.outline.d}
            transform={paths.outline.transform || undefined}
            fill="#1a1a1a"
            fillRule="evenodd"
          />
        ) : (
          <path
            d={paths.outline.d}
            transform={paths.outline.transform || undefined}
            fill="none"
            stroke={outlineColor}
            strokeWidth="0.3"
            fillRule="evenodd"
          />
        ))}
    </>
  );
}

export default Tooth;
