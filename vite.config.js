// Dev server only: the builds set everything on the command line
// (package.json) or pass configFile:false (tools/local-build.mjs).
//
// The dev server serves the game from the repository root and by default
// watches every file in it. Skip the folders other tools write while it
// runs: the private build (tools/local-build.mjs, rebuilt by the private
// link's server), the release outputs, scratch files and your game data.
// On Windows a file being written there can fail to watch (EBUSY) and stop
// the server. The game reads local-assets/ with fetch, not as modules, so
// after converting cars, reload the page.
export default {
  server:{
    watch:{
      ignored:['**/local-build/**','**/local-assets/**','**/forza/**','**/dist/**','**/play/**','**/temp/**','**/no-hesi-maps/**']
    }
  }
}
