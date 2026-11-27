
import os, sys
import math
import setlist_fm_client
from setlist_fm_client.enums import Sort
import datetime
import argparse

gb_mb_id = "6faa7ca7-0d99-4a5e-bfa6-1fd5037520c6"
api_key = os.environ.get("SETLISTFM_API_KEY")
if not api_key:
    sys.exit("Set the SETLISTFM_API_KEY environment variable to your setlist.fm API key.")


def get_all_setlists(mb_id: str):
    """Fetch every setlist for an artist, paging through the full result set."""
    page = 1
    setlists = setlist_fm_client.get_artist_setlists(mb_id, p=page, api_key=api_key, serialize=True)
    all_setlists = [setlists]
    total_pages = math.ceil(setlists.total / setlists.items_per_page)
    for page in range(2, total_pages + 1):
        setlists = setlist_fm_client.get_artist_setlists(mb_id, p=page, api_key=api_key, serialize=True)
        all_setlists.append(setlists)
    return all_setlists


def get_setlist_by_date(mb_id: str, dt: datetime.date):
    """Look up the setlist an artist played on a given date."""
    setlists = setlist_fm_client.search_setlists(artist_mbid=mb_id, date=dt, api_key=api_key, serialize=True)
    return setlists


def get_artist_mbid(name: str):
    """Resolve an artist name to their MusicBrainz ID via setlist.fm's best-matching search result."""
    artists = setlist_fm_client.search_artists(name=name, sort=Sort.relevance, api_key=api_key, serialize=True)
    return artists.artist[0].mbid

def to_mp3tag_file(setlist):
    """Print a setlist's tracks as pipe-delimited rows for Mp3tag import (date|album|title|track|disk)."""
    event = setlist.setlist[0]
    event_date = f"{event.event_date}"
    album_title = f"{event_date} {event.venue.name} - {event.venue.city.name}, {event.venue.city.state_code}"
    sets = event.sets.set
    track = 0
    disk = 0
    for set in sets:
        if set.encore is None:
            disk += 1
        for song in set.song:
            track += 1
            print(f"{event_date}|{album_title}|{song.name}|{track}|{disk}")



if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("-b", "--band", type=str, default="Grateful Dead")
    parser.add_argument("-d", "--date", type=lambda s: datetime.datetime.strptime(s, "%Y-%m-%d"))
    args = parser.parse_args()
    dt = args.date
    b = args.band
    if b == "Grateful Dead":
        mbid = gb_mb_id
    else:
        mbid = get_artist_mbid(b)

    setlist = get_setlist_by_date(mbid, dt)
    to_mp3tag_file(setlist)
