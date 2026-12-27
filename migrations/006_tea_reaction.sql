-- Replace the former Like reaction with the ChaksBook Tea reaction.
ALTER TABLE post_reactions MODIFY reaction ENUM('like','tea','love','haha','wow','sad','angry') NOT NULL;
ALTER TABLE comment_reactions MODIFY reaction ENUM('like','tea','love','haha','wow','sad','angry') NOT NULL;
UPDATE post_reactions SET reaction='tea' WHERE reaction='like';
UPDATE comment_reactions SET reaction='tea' WHERE reaction='like';
ALTER TABLE post_reactions MODIFY reaction ENUM('tea','love','haha','wow','sad','angry') NOT NULL;
ALTER TABLE comment_reactions MODIFY reaction ENUM('tea','love','haha','wow','sad','angry') NOT NULL;
