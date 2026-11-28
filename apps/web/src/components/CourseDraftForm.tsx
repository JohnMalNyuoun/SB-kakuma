import {
  LEARNING_MODES,
  type CourseCreateRequest,
  type CourseSectionInput
} from "@skillbridge/shared";
import { useState, type FormEvent } from "react";
import { CourseCurriculumEditor } from "./CourseCurriculumEditor";

const learningModeLabels = {
  online: "Online",
  physical: "In person",
  hybrid: "Hybrid"
} as const;

export function CourseDraftForm({
  onCreate,
  disabled = false
}: {
  onCreate: (input: CourseCreateRequest) => Promise<void>;
  disabled?: boolean;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [objectivesText, setObjectivesText] = useState("");
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState("");
  const [language, setLanguage] = useState("en");
  const [learningMode, setLearningMode] =
    useState<CourseCreateRequest["learningMode"]>("online");
  const [thumbnailAssetRef, setThumbnailAssetRef] = useState("");
  const [curriculum, setCurriculum] = useState<CourseSectionInput[]>([
    {
      title: "",
      lessons: [
        {
          title: "",
          contentType: "text",
          content: "",
          resources: []
        }
      ]
    }
  ]);
  const [errorMessage, setErrorMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const learningObjectives = objectivesText
      .split("\n")
      .map((objective) => objective.trim())
      .filter(Boolean);
    if (learningObjectives.length === 0 || learningObjectives.length > 20) {
      setErrorMessage("Enter between 1 and 20 learning objectives.");
      return;
    }
    if (
      curriculum.length === 0 ||
      curriculum.some((section) => section.lessons.length === 0)
    ) {
      setErrorMessage("Add at least one module with one lesson.");
      return;
    }

    setErrorMessage("");
    setIsSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim(),
        learningObjectives,
        category: category.trim(),
        level: level.trim(),
        language: language.trim(),
        learningMode,
        ...(thumbnailAssetRef.trim()
          ? { thumbnailAssetRef: thumbnailAssetRef.trim() }
          : {}),
        curriculum
      });
      setTitle("");
      setDescription("");
      setObjectivesText("");
      setCategory("");
      setLevel("");
      setLanguage("en");
      setLearningMode("online");
      setThumbnailAssetRef("");
      setCurriculum([
        {
          title: "",
          lessons: [
            {
              title: "",
              contentType: "text",
              content: "",
              resources: []
            }
          ]
        }
      ]);
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : "Course could not be published."
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="auth-form course-draft-form" onSubmit={submit}>
      <label className="auth-field">
        Course title
        <input
          maxLength={160}
          minLength={3}
          onChange={(event) => setTitle(event.currentTarget.value)}
          required
          value={title}
        />
      </label>
      <CourseCurriculumEditor
        disabled={disabled || isSubmitting}
        onChange={setCurriculum}
        sections={curriculum}
      />
      <label className="auth-field">
        Description
        <textarea
          maxLength={5000}
          onChange={(event) => setDescription(event.currentTarget.value)}
          required
          value={description}
        />
      </label>
      <label className="auth-field">
        Learning objectives (one per line)
        <textarea
          maxLength={5000}
          onChange={(event) => setObjectivesText(event.currentTarget.value)}
          required
          value={objectivesText}
        />
      </label>
      <label className="auth-field">
        Category
        <input
          maxLength={80}
          onChange={(event) => setCategory(event.currentTarget.value)}
          required
          value={category}
        />
      </label>
      <label className="auth-field">
        Learning level
        <input
          maxLength={40}
          onChange={(event) => setLevel(event.currentTarget.value)}
          required
          value={level}
        />
      </label>
      <label className="auth-field">
        Language tag
        <input
          maxLength={255}
          onChange={(event) => setLanguage(event.currentTarget.value)}
          required
          value={language}
        />
      </label>
      <label className="auth-field">
        Managed thumbnail asset reference (optional)
        <input
          maxLength={128}
          onChange={(event) => setThumbnailAssetRef(event.currentTarget.value)}
          value={thumbnailAssetRef}
        />
        <span className="auth-hint">Use a reference from the configured managed-media service.</span>
      </label>
      <label className="auth-field">
        Learning mode
        <select
          onChange={(event) => {
            const value = LEARNING_MODES.find(
              (mode) => mode === event.currentTarget.value
            );
            if (value) {
              setLearningMode(value);
            }
          }}
          value={learningMode}
        >
          {LEARNING_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {learningModeLabels[mode]}
            </option>
          ))}
        </select>
      </label>
      {errorMessage && (
        <p className="auth-message auth-message--error" role="alert">
          {errorMessage}
        </p>
      )}
      <button
        className="button button--primary"
        disabled={disabled || isSubmitting}
        type="submit"
      >
        {isSubmitting ? "Publishing…" : "Publish course"}
      </button>
    </form>
  );
}
