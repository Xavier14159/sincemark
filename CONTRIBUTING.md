# Contributing

Use Node.js 20+ and Git 2.30+. Run `node --test` from this checkout. The tests create and remove temporary repositories. Keep changes small and add a regression test for each fix.

## Manual plugin check

1. Run `claude plugin validate .` at the root of this checkout.
2. In another disposable Git repository, stage a text file, then edit the same file without staging.
3. Launch `claude --plugin-dir "/absolute/path/to/sincemark"`. Run `/sincemark:start demo`.
4. Edit that file again, add a second file and run `/sincemark:review demo`. Check the names and counts, then decline patch inspection. Confirm no file contents were read into chat.
5. Run the review again and allow inspection using only synthetic data. Verify the new edit is highlighted and the staged version is unchanged.
6. Run `/sincemark:forget demo`. Review should now report the missing mark.

Please include your OS, Node and Git versions and a minimal synthetic example in bug reports. Do not attach real snapshots, private patches, access tokens or proprietary source. For sensitive issues, use private vulnerability reporting if available.
