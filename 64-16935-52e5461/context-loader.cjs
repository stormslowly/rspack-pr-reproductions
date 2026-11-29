module.exports = function () {
  const { directories, marker } = this.getOptions();
  for (const directory of directories) this.addContextDependency(directory);
  this.addDependency(marker);
  return "module.exports = 1";
};
