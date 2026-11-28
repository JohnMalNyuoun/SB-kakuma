import mongoose, {
  Schema,
  type Types,
  type HydratedDocument,
  type Model
} from "mongoose";

export interface CourseAnnouncement {
  courseId: Types.ObjectId;
  authorAccountId: Types.ObjectId;
  title: string;
  message: string;
  createdAt: Date;
  updatedAt: Date;
}

export type CourseAnnouncementDocument =
  HydratedDocument<CourseAnnouncement>;

const courseAnnouncementSchema = new Schema<CourseAnnouncement>(
  {
    courseId: {
      type: Schema.Types.ObjectId,
      ref: "Course",
      required: true
    },
    authorAccountId: {
      type: Schema.Types.ObjectId,
      ref: "Account",
      required: true
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160
    },
    message: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 2000
    }
  },
  {
    collection: "course_announcements",
    strict: "throw",
    timestamps: true
  }
);

courseAnnouncementSchema.index(
  { courseId: 1, createdAt: -1, _id: -1 },
  { name: "idx_course_announcements_course_history" }
);

const existingCourseAnnouncementModel =
  mongoose.models.CourseAnnouncement;

export const CourseAnnouncementModel: Model<CourseAnnouncement> =
  existingCourseAnnouncementModel
    ? (existingCourseAnnouncementModel as Model<CourseAnnouncement>)
    : mongoose.model<CourseAnnouncement>(
        "CourseAnnouncement",
        courseAnnouncementSchema
      );
