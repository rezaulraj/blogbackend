// postsController.js - Updated with Cloudinary integration
import Post from "../models/Post.js";
import { validationResult } from "express-validator";
import { v2 as cloudinary } from "cloudinary";
import multer from "multer";
import path from "path";
import fs from "fs";

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Configure multer for temporary file storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = "uploads/temp/";
    // Create directory if it doesn't exist
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    // Generate unique filename
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(
      null,
      file.fieldname + "-" + uniqueSuffix + path.extname(file.originalname)
    );
  },
});

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: function (req, file, cb) {
    // Check if file is an image
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"), false);
    }
  },
});

// @desc    Upload image to Cloudinary
// @route   POST /api/posts/upload
// @access  Private (Authenticated users)
export const uploadImage = async (req, res) => {
  try {
    // Use multer middleware to handle file upload
    upload.single("image")(req, res, async function (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res
            .status(400)
            .json({ message: "File size too large. Maximum 5MB allowed." });
        }
        return res.status(400).json({ message: err.message });
      } else if (err) {
        return res.status(400).json({ message: err.message });
      }

      if (!req.file) {
        return res.status(400).json({ message: "No image file provided" });
      }

      try {
        // Upload to Cloudinary
        const result = await cloudinary.uploader.upload(req.file.path, {
          folder: "blog-posts",
          transformation: [
            { width: 1200, height: 630, crop: "limit", quality: "auto" },
            { format: "auto" },
          ],
        });

        // Delete temporary file
        fs.unlinkSync(req.file.path);

        res.json({
          success: true,
          image: {
            url: result.secure_url,
            publicId: result.public_id,
            width: result.width,
            height: result.height,
          },
        });
      } catch (error) {
        // Delete temporary file on error
        if (req.file && fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
        console.error("Upload error:", error);
        res
          .status(500)
          .json({ message: "Image upload failed", error: error.message });
      }
    });
  } catch (error) {
    console.error("Upload error:", error);
    res
      .status(500)
      .json({ message: "Image upload failed", error: error.message });
  }
};

// @desc    Delete image from Cloudinary
// @route   DELETE /api/posts/upload/:publicId
// @access  Private (Authenticated users)
export const deleteImage = async (req, res) => {
  try {
    const { publicId } = req.params;

    const result = await cloudinary.uploader.destroy(publicId);

    if (result.result === "ok") {
      res.json({ success: true, message: "Image deleted successfully" });
    } else {
      res.status(404).json({ message: "Image not found" });
    }
  } catch (error) {
    console.error("Delete error:", error);
    res
      .status(500)
      .json({ message: "Image deletion failed", error: error.message });
  }
};

// @desc    Get all published posts
// @route   GET /api/posts
// @access  Public
export const getPosts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const filter = { status: "published" };

    // Filter by tag if provided
    if (req.query.tag) {
      filter.tags = req.query.tag.toLowerCase();
    }

    // Filter by author if provided
    if (req.query.author) {
      filter.author = req.query.author;
    }

    const posts = await Post.find(filter)
      .populate("author", "username avatar")
      .sort({ publishedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Post.countDocuments(filter);

    res.json({
      posts,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalPosts: total,
      hasNext: page < Math.ceil(total / limit),
      hasPrev: page > 1,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get single post by slug
// @route   GET /api/posts/:slug
// @access  Public
export const getPostBySlug = async (req, res) => {
  try {
    const post = await Post.findOne({
      slug: req.params.slug,
      status: "published",
    }).populate("author", "username avatar bio");

    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    // Increment view count
    post.viewCount += 1;
    await post.save();

    res.json(post);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Create new post
// @route   POST /api/posts
// @access  Private (Authenticated users)
export const createPost = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { title, content, tags, metaDescription, status, isFeatured, image } =
      req.body;

    const post = new Post({
      title,
      content,
      tags: tags ? tags.map((tag) => tag.toLowerCase().trim()) : [],
      metaDescription,
      status: status || "draft",
      isFeatured: isFeatured || false,
      author: req.user.id,
      image: image || null,
    });

    const savedPost = await post.save();
    await savedPost.populate("author", "username avatar");

    res.status(201).json(savedPost);
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ message: "Post with this title already exists" });
    }
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update post
// @route   PUT /api/posts/:id
// @access  Private (Post author or admin)
export const updatePost = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const post = await Post.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    // Check if user is author or admin
    if (post.author.toString() !== req.user.id && req.user.role !== "admin") {
      return res
        .status(403)
        .json({ message: "Not authorized to update this post" });
    }

    const { title, content, tags, metaDescription, status, isFeatured, image } =
      req.body;

    // If updating image, delete old image from Cloudinary
    if (image && post.image && post.image.publicId !== image.publicId) {
      try {
        await cloudinary.uploader.destroy(post.image.publicId);
      } catch (error) {
        console.error("Error deleting old image:", error);
        // Continue with update even if image deletion fails
      }
    }

    // Only update fields that are provided
    if (title) post.title = title;
    if (content) post.content = content;
    if (tags) post.tags = tags.map((tag) => tag.toLowerCase().trim());
    if (metaDescription) post.metaDescription = metaDescription;
    if (status) post.status = status;
    if (isFeatured !== undefined) post.isFeatured = isFeatured;
    if (image !== undefined) post.image = image;

    const updatedPost = await post.save();
    await updatedPost.populate("author", "username avatar");

    res.json(updatedPost);
  } catch (error) {
    if (error.code === 11000) {
      return res
        .status(400)
        .json({ message: "Post with this title already exists" });
    }
    res.status(500).json({ message: error.message });
  }
};

// @desc    Delete post
// @route   DELETE /api/posts/:id
// @access  Private (Post author or admin)
export const deletePost = async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    // Check if user is author or admin
    if (post.author.toString() !== req.user.id && req.user.role !== "admin") {
      return res
        .status(403)
        .json({ message: "Not authorized to delete this post" });
    }

    // Delete associated image from Cloudinary
    if (post.image && post.image.publicId) {
      try {
        await cloudinary.uploader.destroy(post.image.publicId);
      } catch (error) {
        console.error("Error deleting image:", error);
        // Continue with post deletion even if image deletion fails
      }
    }

    await Post.findByIdAndDelete(req.params.id);

    res.json({ message: "Post deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get user's posts
// @route   GET /api/posts/user/:userId
// @access  Private (Own posts or admin)
export const getUserPosts = async (req, res) => {
  try {
    const userId = req.params.userId;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Check if user is viewing their own posts or is admin
    if (userId !== req.user.id && req.user.role !== "admin") {
      return res
        .status(403)
        .json({ message: "Not authorized to view these posts" });
    }

    const filter = { author: userId };

    // Only show published posts to non-admins viewing someone else's posts
    if (userId !== req.user.id && req.user.role !== "admin") {
      filter.status = "published";
    }

    const posts = await Post.find(filter)
      .populate("author", "username avatar")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Post.countDocuments(filter);

    res.json({
      posts,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalPosts: total,
      hasNext: page < Math.ceil(total / limit),
      hasPrev: page > 1,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get posts for admin dashboard
// @route   GET /api/posts/admin/all
// @access  Private (Admin only)
export const getAdminPosts = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required" });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    const status = req.query.status; // Optional status filter

    const filter = {};
    if (status) {
      filter.status = status;
    }

    const posts = await Post.find(filter)
      .populate("author", "username email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Post.countDocuments(filter);

    res.json({
      posts,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalPosts: total,
      hasNext: page < Math.ceil(total / limit),
      hasPrev: page > 1,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// @desc    Toggle post featured status
// @route   PATCH /api/posts/:id/featured
// @access  Private (Admin only)
export const toggleFeatured = async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required" });
    }

    const post = await Post.findById(req.params.id);

    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    post.isFeatured = !post.isFeatured;
    const updatedPost = await post.save();

    res.json(updatedPost);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
