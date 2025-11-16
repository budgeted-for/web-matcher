module.exports = function(eleventyConfig) {
  // Add custom filters for date and amount formatting
  eleventyConfig.addFilter("formatDate", function(date) {
    if (date instanceof Date) {
      return date.toLocaleDateString();
    }
    return date;
  });

  eleventyConfig.addFilter("formatAmount", function(amount) {
    if (typeof amount === 'number') {
      return amount.toFixed(2);
    }
    return amount;
  });

  eleventyConfig.addFilter("amountClass", function(amount) {
    return amount >= 0 ? 'positive' : 'negative';
  });

  // Configure input and output directories
  return {
    dir: {
      input: "templates",
      output: "_site",
      includes: "_includes"
    },
    // Output only HTML
    templateFormats: ["njk", "html"],
    htmlTemplateEngine: "njk",
    // Don't use markdown
    markdownTemplateEngine: false,
    // Set data directory
    dataTemplateEngine: "njk"
  };
};

