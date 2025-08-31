import mongoose from "mongoose";

const testimonialSchema = new mongoose.Schema(
  {
    author: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500, // Increased from 50 to allow meaningful testimonials
    },
    image: {
      type: String,
      required: true,
    },
    tags: [
      // Changed from 'tag' to 'tags' (plural) for better semantics
      {
        type: String,
        trim: true,
      },
    ],
    rating: {
      type: Number,
      min: 1,
      max: 5,
      default: 5,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Remove unique constraint from text as testimonials might be similar
testimonialSchema.index({ text: 1 }, { unique: false });

export default mongoose.model("Testimonial", testimonialSchema);
