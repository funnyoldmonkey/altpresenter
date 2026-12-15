import {
  Button,
  ColorField,
  FieldRow,
  Icon,
  IconButton,
  InspectorSection,
  Slider,
  Tooltip,
} from "@renderer/components/ui";
import type { EditableBorder, EditableDashStyle } from "@shared/types/deck-editor";

export type LayerDirection = "front" | "forward" | "backward" | "back";
export type SlideAlignAction = "left" | "center" | "right" | "top" | "middle" | "bottom";

export function BorderInspectorSection({
  border,
  forcedEnabled = false,
  onChange,
}: {
  border: EditableBorder | null;
  forcedEnabled?: boolean;
  onChange: (next: EditableBorder | null) => void;
}) {
  const activeBorder: EditableBorder = border ?? {
    color: "#FFFFFF",
    widthPt: 2,
    dash: "solid",
    opacity: 100,
  };

  return (
    <InspectorSection id="el-border" title={forcedEnabled ? "Line style" : "Border"}>
      <div className="space-y-2 py-1">
        <div className="flex flex-wrap items-center gap-1">
          {!forcedEnabled ? (
            <Button
              data-testid="ppt-border-none"
              onClick={() => onChange(null)}
              size="xs"
              variant={border === null ? "primary" : "outline"}
            >
              None
            </Button>
          ) : null}
          {(
            [
              ["solid", "Solid"],
              ["dash", "Dashed"],
              ["dot", "Dotted"],
            ] as readonly [EditableDashStyle, string][]
          ).map(([dash, label]) => (
            <Button
              data-testid={`ppt-border-${dash}`}
              key={dash}
              onClick={() =>
                onChange({
                  ...activeBorder,
                  dash,
                })
              }
              size="xs"
              variant={border !== null && border.dash === dash ? "primary" : "outline"}
            >
              {label}
            </Button>
          ))}
        </div>

        {border !== null ? (
          <>
            <FieldRow label="Color">
              <ColorField
                label="Border color"
                onChange={(color) => onChange({ ...border, color })}
                value={border.color}
              />
            </FieldRow>
            <FieldRow label="Width">
              <Slider
                label="Border width"
                max={16}
                min={0.5}
                onChange={(widthPt) => onChange({ ...border, widthPt })}
                step={0.5}
                unit=" pt"
                value={border.widthPt}
              />
            </FieldRow>
            <FieldRow label="Opacity">
              <Slider
                label="Border opacity"
                max={100}
                min={10}
                onChange={(opacity) => onChange({ ...border, opacity })}
                step={5}
                unit="%"
                value={border.opacity ?? 100}
              />
            </FieldRow>
          </>
        ) : null}
      </div>
    </InspectorSection>
  );
}

export function EffectsInspectorSection({
  cornerRadius,
  showRadius = true,
  shadow,
  onCornerRadiusChange,
  onShadowChange,
}: {
  cornerRadius: number;
  showRadius?: boolean;
  shadow: boolean;
  onCornerRadiusChange?: (val: number) => void;
  onShadowChange: (val: boolean) => void;
}) {
  return (
    <InspectorSection id="el-effects" title="Style & effects">
      <div className="space-y-2 py-1">
        {showRadius && onCornerRadiusChange ? (
          <FieldRow label="Corners">
            <Slider
              label="Corner radius"
              max={50}
              min={0}
              onChange={onCornerRadiusChange}
              step={1}
              unit="%"
              value={cornerRadius}
            />
          </FieldRow>
        ) : null}
        <FieldRow label="Shadow">
          <Button
            data-testid="ppt-el-shadow-toggle"
            onClick={() => onShadowChange(!shadow)}
            size="xs"
            variant={shadow ? "primary" : "outline"}
          >
            {shadow ? "Soft shadow on" : "None"}
          </Button>
        </FieldRow>
      </div>
    </InspectorSection>
  );
}

export function ArrangeInspectorSection({
  index,
  count,
  rot,
  onLayer,
  onAlign,
  onRotate,
}: {
  index: number;
  count: number;
  rot: number;
  onLayer: (dir: LayerDirection) => void;
  onAlign: (align: SlideAlignAction) => void;
  onRotate: (rot: number) => void;
}) {
  return (
    <InspectorSection id="el-arrange" title="Arrange & align">
      <div className="space-y-2 py-1">
        <FieldRow label="Layer">
          <div className="flex items-center gap-1">
            <Tooltip content="Bring to Front (Ctrl+Shift+])">
              <IconButton
                aria-label="Bring to front"
                data-testid="ppt-arrange-front"
                disabled={index >= count - 1}
                onClick={() => onLayer("front")}
                size="sm"
                variant="outline"
              >
                <Icon name="bringToFront" />
              </IconButton>
            </Tooltip>
            <Tooltip content="Bring Forward (Ctrl+])">
              <IconButton
                aria-label="Bring forward"
                data-testid="ppt-arrange-forward"
                disabled={index >= count - 1}
                onClick={() => onLayer("forward")}
                size="sm"
                variant="outline"
              >
                <Icon name="chevronsUp" />
              </IconButton>
            </Tooltip>
            <Tooltip content="Send Backward (Ctrl+[)">
              <IconButton
                aria-label="Send backward"
                data-testid="ppt-arrange-backward"
                disabled={index <= 0}
                onClick={() => onLayer("backward")}
                size="sm"
                variant="outline"
              >
                <Icon name="chevronsDown" />
              </IconButton>
            </Tooltip>
            <Tooltip content="Send to Back (Ctrl+Shift+[)">
              <IconButton
                aria-label="Send to back"
                data-testid="ppt-arrange-back"
                disabled={index <= 0}
                onClick={() => onLayer("back")}
                size="sm"
                variant="outline"
              >
                <Icon name="sendToBack" />
              </IconButton>
            </Tooltip>
          </div>
        </FieldRow>

        <FieldRow label="Align">
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                ["left", "alignStartH", "Align left edge"],
                ["center", "alignCenterH", "Center horizontally"],
                ["right", "alignEndH", "Align right edge"],
                ["top", "alignStartV", "Align top edge"],
                ["middle", "alignCenterV", "Center vertically"],
                ["bottom", "alignEndV", "Align bottom edge"],
              ] as const
            ).map(([action, icon, label]) => (
              <Tooltip content={label} key={action}>
                <IconButton
                  aria-label={label}
                  data-testid={`ppt-align-${action}`}
                  onClick={() => onAlign(action)}
                  size="sm"
                  variant="outline"
                >
                  <Icon name={icon} />
                </IconButton>
              </Tooltip>
            ))}
          </div>
        </FieldRow>

        <FieldRow label="Rotate">
          <div className="flex w-full min-w-0 items-center gap-1">
            <Slider
              className="w-auto min-w-0 flex-1"
              label="Rotation degrees"
              max={359}
              min={0}
              onChange={onRotate}
              step={1}
              unit="°"
              value={Math.round(((rot % 360) + 360) % 360)}
            />
            {rot !== 0 ? (
              <IconButton
                aria-label="Reset rotation"
                className="shrink-0"
                data-testid="ppt-rotate-reset"
                onClick={() => onRotate(0)}
                size="xs"
                title="Reset 0°"
                variant="ghost"
              >
                <Icon className="size-3" name="restart" />
              </IconButton>
            ) : null}
          </div>
        </FieldRow>
      </div>
    </InspectorSection>
  );
}
