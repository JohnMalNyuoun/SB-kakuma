import type { PublicCourse } from "@skillbridge/shared";
import { Link } from "react-router-dom";

const learningModeLabels: Record<PublicCourse["learningMode"], string> = {
  online: "Online",
  physical: "In person",
  hybrid: "Hybrid"
};

export function CourseCard({ course }: { course: PublicCourse }) {
  return (
    <article className="course-card">
      <div className="course-card__metadata">
        <span>{course.category}</span>
        <span>{learningModeLabels[course.learningMode]}</span>
      </div>
      <h2>
        <Link to={`/courses/${encodeURIComponent(course.id)}`}>
          {course.title}
        </Link>
      </h2>
      <p className="course-card__description">{course.description}</p>
      <dl className="course-card__details">
        <div>
          <dt>Level</dt>
          <dd>{course.level}</dd>
        </div>
        <div>
          <dt>Language</dt>
          <dd>{course.language}</dd>
        </div>
      </dl>
      <Link
        className="course-card__link"
        to={`/courses/${encodeURIComponent(course.id)}`}
      >
        View course details
      </Link>
    </article>
  );
}
