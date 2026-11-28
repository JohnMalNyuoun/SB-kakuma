import type {
  CourseLessonInput,
  CourseSectionInput
} from "@skillbridge/shared";

function updateLesson(
  sections: CourseSectionInput[],
  sectionIndex: number,
  lessonIndex: number,
  update: (lesson: CourseLessonInput) => CourseLessonInput
): CourseSectionInput[] {
  return sections.map((section, currentSection) =>
    currentSection !== sectionIndex
      ? section
      : {
          ...section,
          lessons: section.lessons.map((lesson, currentLesson) =>
            currentLesson === lessonIndex ? update(lesson) : lesson
          )
        }
  );
}

export function CourseCurriculumEditor({
  sections,
  onChange,
  disabled = false
}: {
  sections: CourseSectionInput[];
  onChange: (sections: CourseSectionInput[]) => void;
  disabled?: boolean;
}) {
  return (
    <section className="curriculum-editor" aria-label="Course curriculum">
      <h3>Course curriculum</h3>
      <p>Add text or direct HTTPS video lessons. Resources must be HTTPS links.</p>
      {sections.map((section, sectionIndex) => (
        <fieldset className="curriculum-section" key={section.id ?? sectionIndex}>
          <legend>Module {sectionIndex + 1}</legend>
          <label className="auth-field">
            Module title
            <input
              maxLength={160}
              onChange={(event) =>
                onChange(
                  sections.map((item, index) =>
                    index === sectionIndex
                      ? { ...item, title: event.currentTarget.value }
                      : item
                  )
                )
              }
              required
              value={section.title}
            />
          </label>
          {section.lessons.map((lesson, lessonIndex) => (
            <fieldset
              className="curriculum-lesson"
              key={lesson.id ?? lessonIndex}
            >
              <legend>Lesson {lessonIndex + 1}</legend>
              <label className="auth-field">
                Lesson title
                <input
                  maxLength={160}
                  onChange={(event) =>
                    onChange(
                      updateLesson(
                        sections,
                        sectionIndex,
                        lessonIndex,
                        (current) => ({
                          ...current,
                          title: event.currentTarget.value
                        })
                      )
                    )
                  }
                  required
                  value={lesson.title}
                />
              </label>
              <label className="auth-field">
                Lesson type
                <select
                  onChange={(event) => {
                    const contentType = event.currentTarget.value;
                    if (contentType !== "text" && contentType !== "video") {
                      return;
                    }
                    onChange(
                      updateLesson(
                        sections,
                        sectionIndex,
                        lessonIndex,
                        (current) => ({
                          id: current.id,
                          title: current.title,
                          contentType,
                          resources: current.resources,
                          ...(contentType === "text"
                            ? { content: current.content ?? "" }
                            : { videoUrl: current.videoUrl ?? "" })
                        })
                      )
                    );
                  }}
                  value={lesson.contentType}
                >
                  <option value="text">Text</option>
                  <option value="video">Video URL</option>
                </select>
              </label>
              {lesson.contentType === "text" ? (
                <label className="auth-field">
                  Lesson content
                  <textarea
                    maxLength={20000}
                    onChange={(event) =>
                      onChange(
                        updateLesson(
                          sections,
                          sectionIndex,
                          lessonIndex,
                          (current) => ({
                            ...current,
                            content: event.currentTarget.value
                          })
                        )
                      )
                    }
                    required
                    value={lesson.content ?? ""}
                  />
                </label>
              ) : (
                <label className="auth-field">
                  HTTPS video URL
                  <input
                    maxLength={2048}
                    onChange={(event) =>
                      onChange(
                        updateLesson(
                          sections,
                          sectionIndex,
                          lessonIndex,
                          (current) => ({
                            ...current,
                            videoUrl: event.currentTarget.value
                          })
                        )
                      )
                    }
                    placeholder="https://media.example.org/lesson.mp4"
                    required
                    type="url"
                    value={lesson.videoUrl ?? ""}
                  />
                </label>
              )}
              {lesson.resources.map((resource, resourceIndex) => (
                <div
                  className="curriculum-resource"
                  key={`${lesson.id ?? lessonIndex}-resource-${resourceIndex}`}
                >
                  <label className="auth-field">
                    Resource title
                    <input
                      maxLength={160}
                      onChange={(event) =>
                        onChange(
                          updateLesson(
                            sections,
                            sectionIndex,
                            lessonIndex,
                            (current) => ({
                              ...current,
                              resources: current.resources.map((item, index) =>
                                index === resourceIndex
                                  ? { ...item, title: event.currentTarget.value }
                                  : item
                              )
                            })
                          )
                        )
                      }
                      required
                      value={resource.title}
                    />
                  </label>
                  <label className="auth-field">
                    HTTPS resource URL
                    <input
                      maxLength={2048}
                      onChange={(event) =>
                        onChange(
                          updateLesson(
                            sections,
                            sectionIndex,
                            lessonIndex,
                            (current) => ({
                              ...current,
                              resources: current.resources.map((item, index) =>
                                index === resourceIndex
                                  ? { ...item, url: event.currentTarget.value }
                                  : item
                              )
                            })
                          )
                        )
                      }
                      required
                      type="url"
                      value={resource.url}
                    />
                  </label>
                  <button
                    className="button button--secondary"
                    disabled={disabled}
                    onClick={() =>
                      onChange(
                        updateLesson(
                          sections,
                          sectionIndex,
                          lessonIndex,
                          (current) => ({
                            ...current,
                            resources: current.resources.filter(
                              (_item, index) => index !== resourceIndex
                            )
                          })
                        )
                      )
                    }
                    type="button"
                  >
                    Remove resource
                  </button>
                </div>
              ))}
              <div className="curriculum-editor__actions">
                <button
                  className="button button--secondary"
                  disabled={
                    disabled || lesson.resources.length >= 10
                  }
                  onClick={() =>
                    onChange(
                      updateLesson(
                        sections,
                        sectionIndex,
                        lessonIndex,
                        (current) => ({
                          ...current,
                          resources: [
                            ...current.resources,
                            { title: "", url: "" }
                          ]
                        })
                      )
                    )
                  }
                  type="button"
                >
                  Add downloadable resource
                </button>
                <button
                  className="button button--secondary"
                  disabled={disabled}
                  onClick={() =>
                    onChange(
                      sections.map((item, index) =>
                        index === sectionIndex
                          ? {
                              ...item,
                              lessons: item.lessons.filter(
                                (_lesson, currentLesson) =>
                                  currentLesson !== lessonIndex
                              )
                            }
                          : item
                      )
                    )
                  }
                  type="button"
                >
                  Remove lesson
                </button>
              </div>
            </fieldset>
          ))}
          <div className="curriculum-editor__actions">
            <button
              className="button button--secondary"
              disabled={disabled || section.lessons.length >= 50}
              onClick={() =>
                onChange(
                  sections.map((item, index) =>
                    index === sectionIndex
                      ? {
                          ...item,
                          lessons: [
                            ...item.lessons,
                            {
                              title: "",
                              contentType: "text",
                              content: "",
                              resources: []
                            }
                          ]
                        }
                      : item
                  )
                )
              }
              type="button"
            >
              Add lesson
            </button>
            <button
              className="button button--secondary"
              disabled={disabled}
              onClick={() =>
                onChange(
                  sections.filter((_item, index) => index !== sectionIndex)
                )
              }
              type="button"
            >
              Remove module
            </button>
          </div>
        </fieldset>
      ))}
      <button
        className="button button--secondary"
        disabled={disabled || sections.length >= 30}
        onClick={() =>
          onChange([
            ...sections,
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
          ])
        }
        type="button"
      >
        Add module
      </button>
    </section>
  );
}
