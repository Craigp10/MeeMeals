package main

import "testing"

func TestDispatch(t *testing.T) {
	for _, tc := range []struct {
		args    []string
		want    string
		wantErr bool
	}{
		{args: []string{"api"}, want: "serve"},
		{args: []string{"api", "migrate", "up"}, want: "migrate:up"},
		{args: []string{"api", "migrate", "down"}, want: "migrate:down"},
		{args: []string{"api", "migrate", "status"}, want: "migrate:status"},
		{args: []string{"api", "migrate", "bogus"}, wantErr: true},
		{args: []string{"api", "migrate"}, wantErr: true},
		{args: []string{"api", "bogus"}, wantErr: true},
	} {
		got, err := dispatch(tc.args)
		if tc.wantErr {
			if err == nil {
				t.Errorf("%v: got %q, nil; want an error", tc.args, got)
			}
			continue
		}
		if err != nil || got != tc.want {
			t.Errorf("%v: got %q, %v; want %q, nil", tc.args, got, err, tc.want)
		}
	}
}
