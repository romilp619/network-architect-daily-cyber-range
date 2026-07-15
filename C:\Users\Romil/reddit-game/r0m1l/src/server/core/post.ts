import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Breachline SOC: today\'s cybersecurity command challenge',
  });
};
