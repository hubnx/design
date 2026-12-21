<Frame name="Class reunion invitation" w={480} h={672} flex="col" bg="#133C32">
  <Frame name="Yearbook ⇄" w="fill" h="fill" flex="col" p={24} gap={18}>
    <Frame name="Senior class ⇄" w="fill" h="fill" flex="col" gap={16} justify="center">
      <Frame name="Masthead" w="fill" h="hug" flex="col" justify="center" gap={4}>
        <Text name="School" w="fill" textAlign="center" font="Titillium Web" weight={700} size={18} letterSpacing="18%" color="#FFDB80">LINCOLN HIGH SCHOOL</Text>
        <Text name="Class" w="fill" textAlign="center" font="Bebas Neue" size={90} lineHeight="105%" color="#FFFAE9">Class of 2007</Text>
        <Text name="Event" w="fill" textAlign="center" font="Titillium Web" weight={900} size={25} letterSpacing="10%" color="#FFDB80">20-YEAR REUNION</Text>
      </Frame>
      <Frame name="Yearbook strip" w="fill" h="fill" flex="row" gap={8} p={8} bg="#FFFAE9">
        <Rectangle name="Class photo?" w="fill" h="fill" minH={68} fills={[linearGradient([['#829D90', 0], ['#EBDEBE', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
        <Rectangle name="Prom photo?" w="fill" h="fill" minH={68} fills={[linearGradient([['#E9C787', 0], ['#CE9579', 1]], { transform: [[0, 1, 0], [-1, 0, 1]] })]} />
        <Rectangle name="Team photo?" w="fill" h="fill" minH={68} fills={[linearGradient([['#A5C5BF', 0], ['#678D8B', 1]], { transform: [[0.7, 0.7, 0], [-0.7, 0.7, 0.5]] })]} />
      </Frame>
    </Frame>
    <Frame name="Reunion ticket" w="fill" h="hug" flex="col" gap={14} justify="center">
      <Text name="Tagline?" w="fill" textAlign="center" font="Titillium Web" size={19} italic color="#FFFAE9">Come see who still knows the fight song.</Text>
      <Frame name="Dinner" w="fill" h="hug" flex="row" items="center" bg="#FFDB80">
        <Frame name="Ticket stub" w="hug" h="hug" flex="col" px={18}>
          <Text name="Price" font="Bebas Neue" size={53} color="#133C32">$35</Text>
        </Frame>
        <Frame name="Banquet" w="fill" h="hug" flex="col" bg="#FFFAE9" px={16} py={16} gap={2}>
          <Text name="Date and time" w="fill" font="Titillium Web" weight={700} size={19} color="#133C32">Saturday, Sept 25 · 6–10 pm</Text>
          <Text name="Venue" w="fill" font="Titillium Web" size={16} color="#133C32">Union Hall · 42 Oak St, Lincoln</Text>
        </Frame>
      </Frame>
      <Text name="RSVP" w="fill" textAlign="center" font="Titillium Web" weight={700} size={17} color="#FFFAE9">For tickets, call Jo by Sept 10 · (402) 555-0187</Text>
    </Frame>
  </Frame>
</Frame>
