import { useMemo, useState } from "react";
import { useI18n, type MessageKey } from "@renderer/lib/i18n/i18n-provider";
import { ConfirmModal } from "@renderer/components/shared/modal";
import { EditorScreen, EditorStage } from "@renderer/components/shared/editor-screen";
import { OutputView } from "@renderer/components/shared/output-view";
import {
  FontFamilyFields,
  TextStyleFields,
  VerticalAlignField,
  type TextSizeRange,
} from "@renderer/components/shared/style-fields";
import {
  Button,
  ColorField,
  DependentFields,
  FieldRow,
  Icon,
  Inspector,
  InspectorSection,
  Segmented,
  Select,
  Slider,
  Switch,
} from "@renderer/components/ui";
import { toast } from "@renderer/lib/toast";
import { transitionDurationOptions } from "@renderer/lib/transition";
import { useSettledSongFit } from "@renderer/lib/song-fit";
import {
  footerAt,
  previewStageBackgroundFields,
  slideLines,
  slideTranslation,
  songOutputFor,
} from "@renderer/lib/song-output";
import { findSong, resolveSong, useSongStore } from "@renderer/stores/song.store";
import { usePreviewStore } from "@renderer/stores/preview.store";
import { useProjectionStore } from "@renderer/stores/projection.store";
import { useSettingsStore } from "@renderer/stores/settings.store";
import { parseLyrics, withTranslation } from "@shared/song-text";
import { BIBLE_LINE_HEIGHT_MAX, BIBLE_LINE_HEIGHT_MIN, TEXT_ALIGNS, type TextAlign } from "@shared/types/bible-style";
import { INSTANT_TRANSITION, type ProjectionOutput } from "@shared/types/projection";
import {
  DEFAULT_SONG_THEME,
  SONG_FOOTER_ALIGNS,
  SONG_FOOTER_SHOWS,
  SONG_LETTER_SPACING_MAX_EM,
  SONG_LETTER_SPACING_MIN_EM,
  SONG_MARGIN_MAX_CQW,
  SONG_MAX_LINES_MAX,
  SONG_OUTLINE_MAX_CQW,
  SONG_TRANSLATION_SCALE_MAX,
  SONG_TRANSLATION_SCALE_MIN,
  type Song,
  type SongFooterAlign,
  type SongFooterFields,
  type SongFooterShow,
  type SongMargins,
  type SongTheme,
} from "@shared/types/song";

const ALIGN_LABEL: Record<TextAlign, MessageKey> = {
  left: "settings.verse.align.left",
  center: "settings.verse.align.center",
  right: "settings.verse.align.right",
  justify: "settings.verse.align.justify",
};

const FOOTER_SHOW_LABEL: Record<SongFooterShow, MessageKey> = {
  never: "songThemes.footerShow.never",
  first: "songThemes.footerShow.first",
  last: "songThemes.footerShow.last",
  firstAndLast: "songThemes.footerShow.firstAndLast",
  all: "songThemes.footerShow.all",
};

const FOOTER_FIELD_LABEL: Record<keyof SongFooterFields, MessageKey> = {
  title: "songs.title",
  authors: "songs.authors",
  copyright: "songs.copyright",
  ccli: "songs.ccli",
  license: "songThemes.license",
};

const MARGIN_LABEL: Record<keyof SongMargins, MessageKey> = {
  top: "songThemes.margins.top",
  bottom: "songThemes.margins.bottom",
  left: "songThemes.margins.left",
  right: "songThemes.margins.right",
};

const LYRICS_SIZE_RANGE: TextSizeRange = { max: 15, min: 1, step: 0.1 };
const FOOTER_SIZE_RANGE: TextSizeRange = { max: 4, min: 0.5, step: 0.1 };

const SAMPLE: Song = {
  id: 0,
  title: "Sublime gracia",
  number: null,
  authors: "John Newton",
  copyright: "Dominio público",
  ccliNumber: "22025",
  notes: null,
  sections: withTranslation(
    parseLyrics(
      "[Estrofa 1]\nSublime gracia del Señor\nque a un pecador salvó\nfui ciego mas hoy veo yo\nperdido y él me halló\n\n[Estrofa 2]\nEn los peligros o aflicción\nque yo he tenido aquí,\nsu gracia siempre me libró\ny me guiará feliz.",
      "es",
    ).sections,
    parseLyrics(
      "[Estrofa 1]\nAmazing grace, how sweet the sound\nthat saved a wretch like me\nI once was lost, but now am found\nwas blind, but now I see\n\n[Estrofa 2]\n'Twas grace that taught my heart to fear,\nand grace my fears relieved;\nhow precious did that grace appear\nthe hour I first believed.",
      "es",
    ).sections,
  ),
  order: [],
  themeId: null,
  sourceFolder: null,
  file: null,
  updatedAt: 0,
};

/**
 * Single Song Style editor (parallel to `VerseStyleModal`): edits `songs.style`
 * immediately without multi-theme management or per-style backgrounds.
 */
export function SongStyleModal({ onOpenChange, open }: { onOpenChange: (open: boolean) => void; open: boolean }) {
  const { t } = useI18n();
  const style = useSettingsStore((s) => s.settings["songs.style"]);
  const activeBackground = useSettingsStore((s) => s.settings["backgrounds.active"]);
  const license = useSettingsStore((s) => s.settings["songs.ccliLicense"]);
  const update = useSettingsStore((s) => s.update);
  const songs = useSongStore((s) => s.songs);
  const target = usePreviewStore((s) => s.target);
  const liveSongId = useProjectionStore((s) => (s.base?.kind === "song" ? s.base.songId : null));
  const [sample, setSample] = useState<"first" | "last" | "translation">("first");
  const [confirmingReset, setConfirmingReset] = useState(false);

  const patchStyle = (next: Partial<SongTheme>) => {
    const current = useSettingsStore.getState().settings["songs.style"];
    void update({ "songs.style": { ...current, ...next } }).catch((error: unknown) => {
      console.warn("[songs] could not save the song style", error);
      toast.danger(t("songThemes.saveError"));
    });
  };
  const patchFooter = (next: Partial<SongTheme["footer"]>) => patchStyle({ footer: { ...style.footer, ...next } });

  const previewed =
    (target?.kind === "song" ? findSong(songs, target.songId) : null) ??
    (liveSongId !== null ? findSong(songs, liveSongId) : null) ??
    SAMPLE;

  const preview = useMemo(() => {
    const resolved = resolveSong(previewed, style, license);
    return sample === "translation" && !resolved.slides.some((slide) => slide.translation)
      ? resolveSong(SAMPLE, style, license)
      : resolved;
  }, [previewed, style, license, sample]);
  const fit = useSettledSongFit(preview, style);
  const position =
    sample === "last"
      ? preview.slides.length
      : sample === "translation"
        ? Math.max(1, preview.slides.findIndex((slide) => slide.translation) + 1)
        : 1;
  const output: ProjectionOutput | null = fit
    ? {
        ...songOutputFor(
          preview,
          slideLines(preview, position),
          style,
          fit.sizeCqw,
          footerAt(preview, style, { slideIndex: position, detour: null }),
          null,
          sample === "translation" ? slideTranslation(preview, position) : null,
        ),
        ...previewStageBackgroundFields(activeBackground),
        videoUnderlay: null,
        slideVideo: null,
        plates: [],
        transition: INSTANT_TRANSITION,
      }
    : null;

  return (
    <>
      <EditorScreen
        inspector={
          <Inspector id="songStyle" label={t("songs.styleTitle")}>
            <InspectorSection id="lyrics" title={t("songThemes.groups.lyrics")}>
              <FontFamilyFields onChange={(fontFamily) => patchStyle({ fontFamily })} value={style.fontFamily} />
              <TextStyleFields
                onChange={(text) => patchStyle({ text })}
                sizeRange={LYRICS_SIZE_RANGE}
                t={t}
                value={style.text}
              />
              <FieldRow description={t("songThemes.minSizeHint")} label={t("songThemes.minSize")}>
                <Slider
                  label={t("songThemes.minSize")}
                  max={style.text.sizeCqw}
                  min={LYRICS_SIZE_RANGE.min}
                  onChange={(minSizeCqw) => patchStyle({ minSizeCqw: Number(minSizeCqw.toFixed(1)) })}
                  step={0.1}
                  unit="%"
                  value={Math.min(style.minSizeCqw, style.text.sizeCqw)}
                />
              </FieldRow>
              <FieldRow label={t("songThemes.uppercase")}>
                <Switch checked={style.uppercase} onChange={(e) => patchStyle({ uppercase: e.target.checked })} />
              </FieldRow>
              <FieldRow label={t("songThemes.letterSpacing")}>
                <Slider
                  format={(value) => value.toFixed(2)}
                  label={t("songThemes.letterSpacing")}
                  max={SONG_LETTER_SPACING_MAX_EM}
                  min={SONG_LETTER_SPACING_MIN_EM}
                  onChange={(letterSpacingEm) => patchStyle({ letterSpacingEm: Number(letterSpacingEm.toFixed(2)) })}
                  step={0.01}
                  value={style.letterSpacingEm}
                />
              </FieldRow>
              <FieldRow description={t("songThemes.outlineHint")} label={t("songThemes.outline")}>
                <Switch
                  checked={style.outline.enabled}
                  onChange={(e) => patchStyle({ outline: { ...style.outline, enabled: e.target.checked } })}
                />
              </FieldRow>
              <DependentFields enabled={style.outline.enabled}>
                <FieldRow label={t("songThemes.outlineColor")}>
                  <ColorField
                    label={t("songThemes.outlineColor")}
                    onChange={(color) => patchStyle({ outline: { ...style.outline, color } })}
                    value={style.outline.color}
                  />
                </FieldRow>
                <FieldRow label={t("songThemes.outlineWidth")}>
                  <Slider
                    label={t("songThemes.outlineWidth")}
                    max={SONG_OUTLINE_MAX_CQW}
                    min={0.02}
                    onChange={(widthCqw) => patchStyle({ outline: { ...style.outline, widthCqw: Number(widthCqw.toFixed(2)) } })}
                    step={0.02}
                    unit="%"
                    value={style.outline.widthCqw}
                  />
                </FieldRow>
              </DependentFields>
            </InspectorSection>

            <InspectorSection id="spacing" title={t("songThemes.groups.spacing")}>
              <VerticalAlignField onChange={(verticalAlign) => patchStyle({ verticalAlign })} value={style.verticalAlign} />
              <FieldRow label={t("settings.verse.textAlign")}>
                <Select
                  onChange={(align) => patchStyle({ textAlign: align as TextAlign })}
                  options={TEXT_ALIGNS.map((align) => ({ label: t(ALIGN_LABEL[align]), value: align }))}
                  value={style.textAlign}
                />
              </FieldRow>
              <FieldRow label={t("settings.verse.lineHeight")}>
                <Slider
                  format={(value) => value.toFixed(2)}
                  label={t("settings.verse.lineHeight")}
                  max={BIBLE_LINE_HEIGHT_MAX}
                  min={BIBLE_LINE_HEIGHT_MIN}
                  onChange={(lineHeight) => patchStyle({ lineHeight: Number(lineHeight.toFixed(2)) })}
                  step={0.01}
                  value={style.lineHeight}
                />
              </FieldRow>
              {(Object.keys(MARGIN_LABEL) as (keyof SongMargins)[]).map((side) => (
                <FieldRow key={side} label={t(MARGIN_LABEL[side])}>
                  <Slider
                    label={t(MARGIN_LABEL[side])}
                    max={SONG_MARGIN_MAX_CQW}
                    min={0}
                    onChange={(value) =>
                      patchStyle({ margins: { ...style.margins, [side]: Number(value.toFixed(1)) } })
                    }
                    step={0.5}
                    unit="%"
                    value={style.margins[side]}
                  />
                </FieldRow>
              ))}
              <FieldRow description={t("songThemes.maxLinesHint")} label={t("songThemes.maxLines")}>
                <Slider
                  format={(value) => (value === 0 ? t("songThemes.noLimit") : String(value))}
                  label={t("songThemes.maxLines")}
                  max={SONG_MAX_LINES_MAX}
                  min={0}
                  onChange={(maxLines) => patchStyle({ maxLines: Math.round(maxLines) })}
                  step={1}
                  value={style.maxLines}
                />
              </FieldRow>
            </InspectorSection>

            <InspectorSection
              id="footer"
              onFocus={() => setSample(style.footer.show === "first" ? "first" : "last")}
              title={t("songThemes.groups.footer")}
            >
              <FieldRow description={t("songThemes.footerShowHint")} label={t("songThemes.footerShowLabel")}>
                <Select
                  onChange={(show) => patchFooter({ show: show as SongFooterShow })}
                  options={SONG_FOOTER_SHOWS.map((show) => ({ label: t(FOOTER_SHOW_LABEL[show]), value: show }))}
                  value={style.footer.show}
                />
              </FieldRow>
              {style.footer.show === "never" ? null : (
                <>
                  {(Object.keys(FOOTER_FIELD_LABEL) as (keyof SongFooterFields)[]).map((field) => (
                    <FieldRow key={field} label={t(FOOTER_FIELD_LABEL[field])}>
                      <Switch
                        checked={style.footer.fields[field]}
                        onChange={(e) =>
                          patchFooter({ fields: { ...style.footer.fields, [field]: e.target.checked } })
                        }
                      />
                    </FieldRow>
                  ))}
                  <FieldRow label={t("settings.verse.textAlign")}>
                    <Select
                      onChange={(align) => patchFooter({ align: align as SongFooterAlign })}
                      options={SONG_FOOTER_ALIGNS.map((align) => ({ label: t(ALIGN_LABEL[align]), value: align }))}
                      value={style.footer.align}
                    />
                  </FieldRow>
                  <TextStyleFields
                    onChange={(text) => patchFooter({ text })}
                    sizeRange={FOOTER_SIZE_RANGE}
                    t={t}
                    value={style.footer.text}
                  />
                </>
              )}
            </InspectorSection>

            <InspectorSection
              defaultOpen={false}
              id="translation"
              onFocus={() => setSample("translation")}
              title={t("songThemes.groups.translation")}
            >
              <FieldRow description={t("songThemes.translationScaleHint")} label={t("songThemes.translationScale")}>
                <Slider
                  format={(value) => `${Math.round(value * 100)}%`}
                  label={t("songThemes.translationScale")}
                  max={SONG_TRANSLATION_SCALE_MAX}
                  min={SONG_TRANSLATION_SCALE_MIN}
                  onChange={(scale) => patchStyle({ translation: { ...style.translation, scale: Number(scale.toFixed(2)) } })}
                  step={0.05}
                  value={style.translation.scale}
                />
              </FieldRow>
              <FieldRow label={t("songThemes.translationColor")}>
                <ColorField
                  label={t("songThemes.translationColor")}
                  onChange={(color) => patchStyle({ translation: { ...style.translation, color } })}
                  value={style.translation.color}
                />
              </FieldRow>
              <FieldRow label={t("songThemes.translationItalic")}>
                <Switch
                  checked={style.translation.italic}
                  onChange={(e) => patchStyle({ translation: { ...style.translation, italic: e.target.checked } })}
                />
              </FieldRow>
            </InspectorSection>

            <InspectorSection defaultOpen={false} id="transition" title={t("songThemes.groups.transition")}>
              <FieldRow description={t("songThemes.transitionHint")} label={t("songThemes.transition")}>
                <Select
                  onChange={(value) =>
                    patchStyle({ slideTransition: { ...style.slideTransition, style: value as "cut" | "fade" } })
                  }
                  options={[
                    { label: t("songThemes.cut"), value: "cut" },
                    { label: t("songThemes.fade"), value: "fade" },
                  ]}
                  value={style.slideTransition.style}
                />
              </FieldRow>
              {style.slideTransition.style === "fade" ? (
                <FieldRow label={t("songThemes.duration")}>
                  <Select
                    onChange={(value) =>
                      patchStyle({ slideTransition: { ...style.slideTransition, durationMs: Number(value) } })
                    }
                    options={transitionDurationOptions(t, style.slideTransition.durationMs)}
                    value={String(style.slideTransition.durationMs)}
                  />
                </FieldRow>
              ) : null}
            </InspectorSection>

            <div className="p-4">
              <Button
                className="w-full"
                onClick={() => setConfirmingReset(true)}
                title={t("songs.styleResetDesc")}
                variant="outline"
              >
                <Icon name="restart" />
                {t("settings.verse.reset")}
              </Button>
            </div>
          </Inspector>
        }
        onClose={() => onOpenChange(false)}
        open={open}
        title={t("songs.styleTitle")}
      >
        <EditorStage
          below={
            <Segmented
              label={t("songThemes.sample")}
              onChange={setSample}
              options={[
                { label: t("songThemes.sampleFirst"), value: "first" },
                { label: t("songThemes.sampleLast"), value: "last" },
                { label: t("songThemes.sampleTranslation"), value: "translation" },
              ]}
              value={sample}
            />
          }
        >
          {output ? <OutputView mode="preview" output={output} /> : null}
        </EditorStage>
      </EditorScreen>

      <ConfirmModal
        description={t("songs.styleResetBody")}
        onConfirm={async () => {
          await update({ "songs.style": DEFAULT_SONG_THEME });
          toast.success(t("songs.styleResetDone"));
        }}
        onOpenChange={setConfirmingReset}
        open={confirmingReset}
        title={t("songs.styleResetTitle")}
      />
    </>
  );
}
